import "server-only";

import { Temporal } from "temporal-polyfill";

import type {
  BookResult,
  ClubAdapter,
  ClubBooking,
  Sport,
} from "@/clubs/adapter";
import { ClubError } from "@/clubs/errors";
import type { ClubSummary } from "@/clubs/load";
import type { Db } from "@/db/client";
import {
  gatherClubSlots,
  type CircuitBreaker,
} from "@/features/availability/gather-slots";
import { mergeSlots } from "@/features/availability/merge";

import { rankCandidates } from "./club-choice";
import {
  MAX_UPCOMING,
  attachMember,
  confirmBooking,
  failBooking,
  findSameBooking,
  isClaimed,
  loadBooking,
  markPending,
  placeHold,
  type BookingView,
} from "./ledger-service";
import {
  createClubMember,
  loadBookingPerson,
  resolveIdentities,
  type ClubIdentity,
} from "./member-service";
import { nearestTimes } from "./nearest-times";

// The booking saga (decisions.md). For one person and one time:
//   1. re-check the time live with every club (the list may be stale),
//   2. find who they are at each club that has it,
//   3. rank the courts (club-choice.ts),
//   4. for each court in turn: hold it in our database → create the
//      member if needed → book at the club → confirm in our database.
// Each step has an undo: a refused booking releases the hold and moves to
// the next court; a booking we can't record is cancelled at the club. A
// club that doesn't answer a booking leaves it "pending": we never say
// booked or failed until we know.

/** Club bookings tried before giving up, so one request stays bounded. */
export const MAX_CLUB_ATTEMPTS = 3;

export interface BookingRequest {
  /** Our person, signed in with a verified phone. */
  personId: string;
  sport: Sport;
  start: Temporal.Instant;
  end: Temporal.Instant;
  /** A member number they typed (either club), to match them by. */
  memberId?: string;
}

export interface OpenTime {
  start: Temporal.Instant;
  end: Temporal.Instant;
}

export type BookingOutcome =
  | { kind: "booked"; booking: BookingView }
  /** The club didn't answer in time; check again with checkBooking. */
  | { kind: "pending"; bookingId: string; clubName: string }
  /**
   * Every court that had it is gone. `unanswered` names clubs that
   * didn't answer, so the time may also have been there.
   */
  | { kind: "taken"; nearest: OpenTime[]; unanswered: string[] }
  /** The time wasn't in any answer, and some clubs didn't answer. */
  | { kind: "unanswered"; nearest: OpenTime[]; unanswered: string[] }
  | { kind: "limit"; max: number }
  /** They already have a booking at an overlapping time. */
  | { kind: "overlap" }
  /** The club has their phone under another name. */
  | { kind: "name_mismatch" }
  /** Something of ours broke; nothing was booked that we know of. */
  | { kind: "error" };

export interface SagaDeps {
  db: Db;
  adapters: readonly ClubAdapter[];
  clubs: readonly ClubSummary[];
  breaker: CircuitBreaker;
  now: () => Temporal.Instant;
  log?: (message: string) => void;
}

export async function runBookingSaga(
  deps: SagaDeps,
  request: BookingRequest,
): Promise<BookingOutcome> {
  const { db, adapters, clubs, log = console.warn } = deps;
  const { sport, start, end } = request;
  if (clubs.length === 0) return { kind: "error" };

  // 1. Re-check live (days in the first club's zone, decisions.md), while
  // loading the person: the two don't depend on each other.
  const date = start.toZonedDateTimeISO(clubs[0]!.timeZone).toPlainDate();
  const [person, answers] = await Promise.all([
    loadBookingPerson(db, request.personId),
    gatherClubSlots(adapters, {
      date,
      sport,
      now: deps.now(),
      breaker: deps.breaker,
      log,
    }),
  ]);
  if (!person) return { kind: "error" };
  const slotsByClub = new Map(
    answers.flatMap((a) => (a.status === "ok" ? [[a.clubId, a.slots]] : [])),
  );
  const merged = mergeSlots(
    [...slotsByClub].map(([clubId, slots]) => ({ clubId, slots })),
  );
  const unanswered = answers
    .filter((a) => a.status === "unavailable")
    .map((a) => clubName(clubs, a.clubId));
  const nearest = () =>
    nearestTimes(merged, { sport, start, end }).map(({ start, end }) => ({
      start,
      end,
    }));

  const row = merged.find((r) => r.start.equals(start) && r.end.equals(end));
  if (!row) {
    return unanswered.length > 0
      ? { kind: "unanswered", nearest: nearest(), unanswered }
      : { kind: "taken", nearest: nearest(), unanswered };
  }

  // 2. Who they are at each club that has the time.
  const clubIds = new Set(row.candidates.map((c) => c.clubId));
  const identities = await resolveIdentities(
    db,
    adapters.filter((a) => clubIds.has(a.clubId)),
    person,
    request.memberId,
    log,
  );
  const identity = (clubId: string): ClubIdentity =>
    identities.byClub.get(clubId) ?? { kind: "unavailable" };
  const usable = row.candidates.filter((c) => {
    const kind = identity(c.clubId).kind;
    return kind === "member" || kind === "create";
  });
  if (usable.length === 0) {
    const mismatch = [...clubIds].some(
      (id) => identity(id).kind === "name_mismatch",
    );
    if (mismatch) return { kind: "name_mismatch" };
    return {
      kind: "unanswered",
      nearest: nearest(),
      unanswered: [...clubIds].map((id) => clubName(clubs, id)),
    };
  }

  // 3. Rank the courts.
  const ranked = rankCandidates(usable, {
    start,
    end,
    memberClubIds: new Set(
      [...clubIds].filter((id) => identity(id).kind === "member"),
    ),
    slotsByClub,
  });

  // 4. Hold → member → club → confirm, court by court.
  const skipClubs = new Set<string>();
  let attempts = 0;
  for (const candidate of ranked) {
    if (attempts >= MAX_CLUB_ATTEMPTS) break;
    const { clubId } = candidate;
    const adapter = adapters.find((a) => a.clubId === clubId);
    if (!adapter || skipClubs.has(clubId)) continue;

    const hold = await placeHold(
      db,
      {
        personId: person.id,
        clubId,
        courtId: candidate.courtId,
        courtName: candidate.courtName,
        sport,
        activity: candidate.activity,
        start,
        end,
      },
      deps.now(),
    );
    if (hold.kind === "court_taken") continue;
    if (hold.kind === "limit") return { kind: "limit", max: MAX_UPCOMING };
    if (hold.kind === "person_overlap") {
      return sameTimeAgain(deps, person.id, request);
    }
    const { bookingId } = hold;

    // The member record, created now if this club has none for them.
    let member = identity(clubId);
    if (member.kind === "create") {
      try {
        const created = await createClubMember(
          db,
          adapter,
          person,
          identities.hints,
        );
        if (created.kind === "member") {
          member = { ...created };
          identities.byClub.set(clubId, member);
        } else {
          log(`${clubId}: member refused: ${created.reason}`);
        }
      } catch (error) {
        log(`${clubId}: creating a member failed: ${describe(error)}`);
      }
    }
    if (member.kind !== "member") {
      await failBooking(db, bookingId, "member_unavailable");
      skipClubs.add(clubId);
      continue;
    }
    await attachMember(db, bookingId, member.rowId);

    attempts++;
    let result: BookResult;
    try {
      result = await adapter.book({
        courtId: candidate.courtId,
        activity: candidate.activity,
        start,
        end,
        memberExternalId: member.externalId,
      });
    } catch (error) {
      log(`${clubId}: booking failed: ${describe(error)}`);
      if (
        error instanceof ClubError &&
        (error.kind === "unavailable" || error.kind === "auth")
      ) {
        // Nothing was written at the club (a read failed, or our key).
        await failBooking(db, bookingId, `club_${error.kind}`);
        skipClubs.add(clubId);
        continue;
      }
      // A write that may or may not have happened: find out before
      // saying either way.
      if (!(await markPending(db, bookingId))) {
        log(`${clubId}: booking ${bookingId} needs reconciliation`);
      }
      return {
        kind: "pending",
        bookingId,
        clubName: clubName(clubs, clubId),
      };
    }

    if (result.kind === "slot_taken") {
      await failBooking(
        db,
        bookingId,
        result.orphanedExternalId ? "needs_reconciliation" : "slot_taken",
        result.orphanedExternalId,
      );
      continue;
    }
    if (result.kind === "rejected") {
      log(`${clubId}: booking refused: ${result.reason}`);
      await failBooking(db, bookingId, `rejected:${result.reason}`);
      continue;
    }

    const confirmed = await recordClubBooking(
      deps,
      adapter,
      bookingId,
      result.booking.externalId,
    );
    if (confirmed === "lost") continue;
    if (confirmed === "error") return { kind: "error" };
    const view = await loadBooking(db, bookingId, person.id);
    return view ? { kind: "booked", booking: view } : { kind: "error" };
  }

  return { kind: "taken", nearest: nearest(), unanswered };
}

/**
 * The club booked it; now our record. If we can't write it, the club
 * booking is undone, so nobody holds a court we don't know about.
 */
async function recordClubBooking(
  deps: SagaDeps,
  adapter: ClubAdapter,
  bookingId: string,
  externalId: string,
): Promise<"confirmed" | "lost" | "error"> {
  const { db, log = console.warn } = deps;
  let error: unknown = null;
  try {
    if (await confirmBooking(db, bookingId, externalId)) return "confirmed";
  } catch (e) {
    error = e;
  }
  // Our hold expired and was cleared, or the database failed: undo.
  log(
    `${adapter.clubId}: couldn't record booking ${externalId}, cancelling it: ${error ? describe(error) : "hold no longer held"}`,
  );
  try {
    await adapter.cancel(externalId);
    await failBooking(db, bookingId, "undone").catch(() => {});
  } catch (cancelError) {
    log(
      `${adapter.clubId}: booking ${externalId} needs reconciliation: ${describe(cancelError)}`,
    );
    await failBooking(db, bookingId, "needs_reconciliation", externalId).catch(
      () => {},
    );
  }
  return error ? "error" : "lost";
}

/**
 * They already have a booking overlapping this time. If it's this very
 * time (a double tap, or a second tab), show that booking instead.
 */
async function sameTimeAgain(
  deps: SagaDeps,
  personId: string,
  request: BookingRequest,
): Promise<BookingOutcome> {
  const same = await findSameBooking(
    deps.db,
    personId,
    request.sport,
    request.start,
    request.end,
  );
  if (!same) return { kind: "overlap" };
  const view = await loadBooking(deps.db, same.id, personId);
  if (!view) return { kind: "overlap" };
  return view.status === "confirmed"
    ? { kind: "booked", booking: view }
    : { kind: "pending", bookingId: view.id, clubName: view.clubName };
}

export type CheckOutcome =
  | { kind: "booked"; booking: BookingView }
  | { kind: "pending"; clubName: string }
  | { kind: "not_booked" }
  /** No such booking for this person. */
  | { kind: "not_found" };

/**
 * Settles a booking the club didn't answer. Northside lists only our
 * bookings, so a match is reliable; Riverside lists everyone's, so a
 * matching reservation is our best guess (the adapter checked the court
 * was free just before booking). If the club still can't be asked, it
 * stays pending.
 */
export async function checkBooking(
  deps: SagaDeps,
  personId: string,
  bookingId: string,
): Promise<CheckOutcome> {
  const { db, log = console.warn } = deps;
  const booking = await loadBooking(db, bookingId, personId);
  if (!booking) return { kind: "not_found" };
  switch (booking.status) {
    case "confirmed":
      return { kind: "booked", booking };
    case "failed":
    case "cancelled":
      return { kind: "not_booked" };
    case "holding":
      // Another request is still working on it.
      return { kind: "pending", clubName: booking.clubName };
    case "pending":
      break;
  }

  const adapter = deps.adapters.find((a) => a.clubId === booking.clubId);
  const stillPending = { kind: "pending", clubName: booking.clubName } as const;
  if (!adapter) return stillPending;

  const date = booking.start.toZonedDateTimeISO(booking.timeZone).toPlainDate();
  let atClub;
  try {
    atClub = await adapter.getBookings(date);
  } catch (error) {
    log(`${booking.clubId}: checking booking failed: ${describe(error)}`);
    return stillPending;
  }

  // "lost" means another check settled it first: report what it found.
  await settlePending(db, booking, atClub);
  const view = await loadBooking(db, booking.id, personId);
  if (!view) return { kind: "not_found" };
  return view.status === "confirmed"
    ? { kind: "booked", booking: view }
    : { kind: "not_booked" };
}

/**
 * Settles a pending booking from the club's bookings on its date: booked
 * when an unclaimed active booking matches its court and time, else
 * failed. "lost" when the row was settled elsewhere first.
 */
export async function settlePending(
  db: Db,
  booking: BookingView,
  atClub: readonly ClubBooking[],
): Promise<"booked" | "not_booked" | "lost"> {
  for (const found of atClub) {
    if (
      found.status !== "active" ||
      found.courtId !== booking.courtId ||
      !found.start.equals(booking.start) ||
      !found.end.equals(booking.end) ||
      (await isClaimed(db, booking.clubId, found.externalId, booking.id))
    ) {
      continue;
    }
    return (await confirmBooking(db, booking.id, found.externalId))
      ? "booked"
      : "lost";
  }
  await failBooking(db, booking.id, "not_at_club");
  return "not_booked";
}

export function clubName(
  clubs: readonly ClubSummary[],
  clubId: string,
): string {
  return clubs.find((c) => c.id === clubId)?.name ?? clubId;
}

/** For logs: club errors carry no personal data. */
export function describe(error: unknown): string {
  if (error instanceof ClubError) return `${error.kind}: ${error.message}`;
  return error instanceof Error ? `${error.name}: ${error.message}` : "unknown";
}
