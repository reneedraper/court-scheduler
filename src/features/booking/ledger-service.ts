import "server-only";

import { and, asc, eq, gt, inArray, lt, ne, or, sql } from "drizzle-orm";
import { Temporal } from "temporal-polyfill";

import type { Sport } from "@/clubs/adapter";
import type { Db } from "@/db/client";
import { bookings, clubMembers, clubs, people } from "@/db/schema";

// Our own record of every booking, and the "hold" step of the saga. The
// exclusion constraints on bookings (see the hand-written migration) are
// what make holds safe: Postgres refuses a second active booking on a
// court, or for a person, that overlaps one already there, however many
// requests race. Every function here is one short transaction; none is
// ever open while a club is being called.

/** Long enough for member creation plus a booking at an 8 s write timeout. */
export const HOLD_SECONDS = 120;
/**
 * Guardrail: upcoming bookings one phone may have at once, across every
 * person on it. Per phone, not per person: one verified phone can sign in
 * under any number of names (security review, 2026-12-16).
 */
export const MAX_UPCOMING = 3;

const ACTIVE = ["holding", "pending", "confirmed"] as const;

export interface HoldRequest {
  personId: string;
  clubId: string;
  courtId: string;
  courtName: string;
  sport: Sport;
  activity: string;
  start: Temporal.Instant;
  end: Temporal.Instant;
}

export type HoldResult =
  | { kind: "held"; bookingId: string }
  /** Someone else holds or booked this court then, through our app. */
  | { kind: "court_taken" }
  /** The person already has an active booking that overlaps. */
  | { kind: "person_overlap" }
  /** Their phone already has MAX_UPCOMING upcoming bookings. */
  | { kind: "limit" };

/**
 * Holds the court in our database before we call the club. Expired holds
 * on that court, or the person's own, are cleared first: a constraint
 * can't use "now", and a request that crashed mid-saga must not block a
 * court forever. The upcoming-bookings cap is counted per phone under a
 * per-phone advisory lock, since constraints can't count rows.
 */
export async function placeHold(
  db: Db,
  hold: HoldRequest,
  now: Temporal.Instant,
): Promise<HoldResult> {
  const at = toDate(now);
  try {
    return await db.transaction(async (tx): Promise<HoldResult> => {
      const [owner] = await tx
        .select({ phone: people.phoneE164 })
        .from(people)
        .where(eq(people.id, hold.personId));
      if (!owner) throw new Error("placeHold: no such person");

      // Phone first, then court, always in that order. The court lock
      // matters: two inserts racing for one court each wait on the
      // other's uncommitted row through the exclusion constraint, which
      // Postgres ends as a deadlock. Queued on the lock, the second simply
      // sees the first's hold and is refused.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`booking-phone:${owner.phone}`}, 0))`,
      );
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`court:${hold.clubId}:${hold.courtId}`}, 0))`,
      );

      await tx
        .update(bookings)
        .set({ status: "failed", failureReason: "hold_expired" })
        .where(
          and(
            eq(bookings.status, "holding"),
            lt(bookings.holdExpiresAt, at),
            or(
              and(
                eq(bookings.clubId, hold.clubId),
                eq(bookings.courtId, hold.courtId),
              ),
              eq(bookings.personId, hold.personId),
            ),
          ),
        );

      const [{ upcoming }] = await tx
        .select({ upcoming: sql<number>`count(*)::int` })
        .from(bookings)
        .innerJoin(people, eq(people.id, bookings.personId))
        .where(
          and(
            eq(people.phoneE164, owner.phone),
            inArray(bookings.status, ACTIVE),
            gt(bookings.startsAt, at),
          ),
        );
      if (upcoming >= MAX_UPCOMING) return { kind: "limit" };

      const [row] = await tx
        .insert(bookings)
        .values({
          personId: hold.personId,
          clubId: hold.clubId,
          courtId: hold.courtId,
          courtName: hold.courtName,
          sport: hold.sport,
          activity: hold.activity,
          startsAt: toDate(hold.start),
          endsAt: toDate(hold.end),
          status: "holding",
          holdExpiresAt: toDate(now.add({ seconds: HOLD_SECONDS })),
        })
        .returning({ id: bookings.id });
      return { kind: "held", bookingId: row!.id };
    });
  } catch (error) {
    const constraint = exclusionConstraint(error);
    if (constraint === "bookings_no_court_overlap") {
      return { kind: "court_taken" };
    }
    if (constraint === "bookings_no_person_overlap") {
      return { kind: "person_overlap" };
    }
    throw error;
  }
}

export type Guardrail =
  /** Their phone already has MAX_UPCOMING upcoming bookings. */
  | { kind: "limit"; max: number }
  /** They already have this exact time (any status that holds it). */
  | { kind: "same" }
  /** They have another booking that overlaps it. */
  | { kind: "overlap" };

/**
 * What would stop this person booking this time, checked before they
 * confirm. placeHold checks the same rules again, under locks, since
 * this read can go stale.
 */
export async function findGuardrail(
  db: Db,
  personId: string,
  start: Temporal.Instant,
  end: Temporal.Instant,
  now: Temporal.Instant,
): Promise<Guardrail | null> {
  const phoneRows = await db
    .select({
      personId: bookings.personId,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
    })
    .from(bookings)
    .innerJoin(people, eq(people.id, bookings.personId))
    .where(
      and(
        eq(
          people.phoneE164,
          db
            .select({ phone: people.phoneE164 })
            .from(people)
            .where(eq(people.id, personId)),
        ),
        inArray(bookings.status, ACTIVE),
        gt(bookings.endsAt, toDate(now)),
      ),
    );
  // Same time and overlap are per person; the cap is per phone.
  const rows = phoneRows.filter((r) => r.personId === personId);
  const from = start.epochMilliseconds;
  const to = end.epochMilliseconds;
  const same = rows.some(
    (r) => r.startsAt.getTime() === from && r.endsAt.getTime() === to,
  );
  if (same) return { kind: "same" };
  if (
    rows.some((r) => r.startsAt.getTime() < to && from < r.endsAt.getTime())
  ) {
    return { kind: "overlap" };
  }
  const upcoming = phoneRows.filter(
    (r) => r.startsAt.getTime() > now.epochMilliseconds,
  ).length;
  return upcoming >= MAX_UPCOMING ? { kind: "limit", max: MAX_UPCOMING } : null;
}

/** Records which member record the booking is made under. */
export async function attachMember(
  db: Db,
  bookingId: string,
  clubMemberId: string,
): Promise<void> {
  await db
    .update(bookings)
    .set({ clubMemberId })
    .where(eq(bookings.id, bookingId));
}

/**
 * Marks a held or pending booking as booked at the club. False when the
 * row was no longer held or pending (its hold expired and was cleared):
 * the caller must then undo the club booking.
 */
export async function confirmBooking(
  db: Db,
  bookingId: string,
  externalId: string,
): Promise<boolean> {
  const rows = await db
    .update(bookings)
    .set({ status: "confirmed", externalId, holdExpiresAt: null })
    .where(
      and(
        eq(bookings.id, bookingId),
        inArray(bookings.status, ["holding", "pending"]),
      ),
    )
    .returning({ id: bookings.id });
  return rows.length === 1;
}

/**
 * Releases a hold, or settles a pending booking, as failed. `externalId`
 * is kept when the club still has a booking we couldn't undo, so it can
 * be found and reconciled.
 */
export async function failBooking(
  db: Db,
  bookingId: string,
  reason: string,
  externalId?: string,
): Promise<void> {
  await db
    .update(bookings)
    .set({
      status: "failed",
      failureReason: reason,
      ...(externalId ? { externalId } : {}),
    })
    .where(
      and(
        eq(bookings.id, bookingId),
        inArray(bookings.status, ["holding", "pending"]),
      ),
    );
}

/**
 * The club didn't answer a booking in time: it may or may not have it.
 * The row keeps the court taken until a check settles it. False when the
 * row was no longer held.
 */
export async function markPending(db: Db, bookingId: string): Promise<boolean> {
  const rows = await db
    .update(bookings)
    .set({ status: "pending", holdExpiresAt: null })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, "holding")))
    .returning({ id: bookings.id });
  return rows.length === 1;
}

/** The person's active booking for exactly this time, if any. */
export async function findSameBooking(
  db: Db,
  personId: string,
  sport: Sport,
  start: Temporal.Instant,
  end: Temporal.Instant,
): Promise<{ id: string; status: BookingStatus } | null> {
  const [row] = await db
    .select({ id: bookings.id, status: bookings.status })
    .from(bookings)
    .where(
      and(
        eq(bookings.personId, personId),
        eq(bookings.sport, sport),
        eq(bookings.startsAt, toDate(start)),
        eq(bookings.endsAt, toDate(end)),
        inArray(bookings.status, ACTIVE),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** True when another of our bookings already claims this club booking. */
export async function isClaimed(
  db: Db,
  clubId: string,
  externalId: string,
  bookingId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.clubId, clubId),
        eq(bookings.externalId, externalId),
        ne(bookings.id, bookingId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export type BookingStatus = (typeof bookings.status.enumValues)[number];

/** A booking with what the booked screen shows. */
export interface BookingView {
  id: string;
  personId: string;
  status: BookingStatus;
  clubId: string;
  clubName: string;
  timeZone: string;
  courtId: string;
  courtName: string;
  sport: Sport;
  activity: string;
  start: Temporal.Instant;
  end: Temporal.Instant;
  /** The club's booking id, once it has one. */
  externalId: string | null;
  /** The member number at that club, once known. */
  memberNumber: string | null;
  /** True when we created that membership for this booking. */
  membershipCreated: boolean;
}

/** One booking, or null when it doesn't exist or isn't this person's. */
export async function loadBooking(
  db: Db,
  bookingId: string,
  personId: string,
): Promise<BookingView | null> {
  const [row] = await selectViews(db).where(
    and(eq(bookings.id, bookingId), eq(bookings.personId, personId)),
  );
  return row ? toView(row) : null;
}

/**
 * Every booking the person made through our app that got as far as the
 * club, oldest first. Failed attempts are left out: nothing was booked.
 */
export async function listBookings(
  db: Db,
  personId: string,
): Promise<BookingView[]> {
  const rows = await selectViews(db)
    .where(and(eq(bookings.personId, personId), ne(bookings.status, "failed")))
    .orderBy(asc(bookings.startsAt));
  return rows.map(toView);
}

/**
 * Marks a confirmed booking cancelled, once the club has said so. False
 * when it wasn't confirmed (already cancelled, say).
 */
export async function markCancelled(
  db: Db,
  bookingId: string,
): Promise<boolean> {
  const rows = await db
    .update(bookings)
    .set({ status: "cancelled" })
    .where(and(eq(bookings.id, bookingId), eq(bookings.status, "confirmed")))
    .returning({ id: bookings.id });
  return rows.length === 1;
}

function selectViews(db: Db) {
  return db
    .select({
      id: bookings.id,
      personId: bookings.personId,
      status: bookings.status,
      clubId: bookings.clubId,
      clubName: clubs.name,
      timeZone: clubs.timezone,
      courtId: bookings.courtId,
      courtName: bookings.courtName,
      sport: bookings.sport,
      activity: bookings.activity,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
      externalId: bookings.externalId,
      createdAt: bookings.createdAt,
      memberNumber: clubMembers.externalId,
      memberCreatedByUs: clubMembers.createdByUs,
      memberCreatedAt: clubMembers.createdAt,
    })
    .from(bookings)
    .innerJoin(clubs, eq(clubs.id, bookings.clubId))
    .leftJoin(clubMembers, eq(clubMembers.id, bookings.clubMemberId))
    .$dynamic();
}

type ViewRow = Awaited<ReturnType<typeof selectViews>>[number];

function toView(row: ViewRow): BookingView {
  return {
    id: row.id,
    personId: row.personId,
    status: row.status,
    clubId: row.clubId,
    clubName: row.clubName,
    timeZone: row.timeZone,
    courtId: row.courtId,
    courtName: row.courtName,
    sport: row.sport,
    activity: row.activity,
    start: fromDate(row.startsAt),
    end: fromDate(row.endsAt),
    externalId: row.externalId,
    memberNumber: row.memberNumber,
    // Created during this booking, not on an earlier one.
    membershipCreated:
      row.memberCreatedByUs === true &&
      row.memberCreatedAt !== null &&
      row.memberCreatedAt.getTime() >= row.createdAt.getTime(),
  };
}

/** Which exclusion constraint refused a write, if that's what happened. */
export function exclusionConstraint(error: unknown): string | null {
  // Drizzle wraps the driver's error; the Postgres fields are on the cause.
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    const fields = e as { code?: unknown; constraint_name?: unknown };
    if (fields.code === "23P01" && typeof fields.constraint_name === "string") {
      return fields.constraint_name;
    }
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

function toDate(instant: Temporal.Instant): Date {
  return new Date(instant.epochMilliseconds);
}

function fromDate(date: Date): Temporal.Instant {
  return Temporal.Instant.fromEpochMilliseconds(date.getTime());
}
