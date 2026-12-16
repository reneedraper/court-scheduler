import "server-only";

import type { ClubBooking } from "@/clubs/adapter";

import {
  listBookings,
  loadBooking,
  markCancelled,
  type BookingView,
} from "./ledger-service";
import { clubName, settlePending, type SagaDeps } from "./saga-service";
import { describeError } from "@/lib/describe-error";

// My bookings (decisions.md): only bookings made through our app, synced
// with the clubs on every visit (one call per club per date), and cancel,
// which is marked only once the club confirms it.

export type MyBookingsDeps = Pick<
  SagaDeps,
  "db" | "adapters" | "clubs" | "now" | "log"
>;

export interface MyBookings {
  /** Oldest first. */
  bookings: BookingView[];
  /** Clubs we couldn't ask, so their bookings may be out of date. */
  unanswered: string[];
}

/**
 * The person's bookings, after asking the clubs about the ones that can
 * still change: pending ones are settled (booked or not), and upcoming
 * booked ones the club has cancelled (at its front desk, say) are marked
 * cancelled. A club that doesn't answer leaves its bookings as they were.
 */
export async function syncMyBookings(
  deps: MyBookingsDeps,
  personId: string,
): Promise<MyBookings> {
  const { db, adapters, clubs, log = console.warn } = deps;
  const now = deps.now();
  const listed = await listBookings(db, personId);

  // Pending: we don't know yet. Confirmed and not over: the club may have
  // cancelled it. Holding: a booking request is still working on it.
  const toCheck = listed.filter(
    (b) =>
      b.status === "pending" ||
      (b.status === "confirmed" &&
        b.externalId !== null &&
        b.end.epochMilliseconds > now.epochMilliseconds),
  );
  if (toCheck.length === 0) return { bookings: listed, unanswered: [] };

  const groups = Map.groupBy(
    toCheck,
    (b) =>
      `${b.clubId}|${b.start.toZonedDateTimeISO(b.timeZone).toPlainDate()}`,
  );
  const unanswered = new Set<string>();
  await Promise.all(
    [...groups.values()].map(async (group) => {
      const first = group[0]!;
      const adapter = adapters.find((a) => a.clubId === first.clubId);
      let atClub: ClubBooking[];
      try {
        if (!adapter) throw new Error("no adapter");
        atClub = await adapter.getBookings(
          first.start.toZonedDateTimeISO(first.timeZone).toPlainDate(),
        );
      } catch (error) {
        log(
          `${first.clubId}: syncing bookings failed: ${describeError(error)}`,
        );
        unanswered.add(clubName(clubs, first.clubId));
        return;
      }
      for (const booking of group) {
        if (booking.status === "pending") {
          await settlePending(db, booking, atClub);
          continue;
        }
        const found = atClub.find((b) => b.externalId === booking.externalId);
        // Missing from the list proves nothing (Northside lists only our
        // key's bookings), so only the club's own "cancelled" counts.
        if (found?.status === "cancelled") {
          await markCancelled(db, booking.id);
        }
      }
    }),
  );

  return {
    bookings: await listBookings(db, personId),
    unanswered: [...unanswered],
  };
}

export type CancelOutcome =
  | { kind: "cancelled" }
  /** No such booking for this person. */
  | { kind: "not_found" }
  /** Only booked, upcoming bookings can be cancelled. */
  | { kind: "not_cancellable" }
  /** It has started (or ended). */
  | { kind: "started" }
  /** The club said no; it's still booked as far as we know. */
  | { kind: "refused"; clubName: string }
  /** The club didn't answer; it's still booked. Safe to try again. */
  | { kind: "unanswered"; clubName: string };

/**
 * Cancels the person's booking at the club, then in our database. Both
 * clubs' cancels are safe to repeat, so a timeout is simply "try again".
 */
export async function cancelMyBooking(
  deps: MyBookingsDeps,
  personId: string,
  bookingId: string,
): Promise<CancelOutcome> {
  const { db, adapters, log = console.warn } = deps;
  const booking = await loadBooking(db, bookingId, personId);
  if (!booking) return { kind: "not_found" };
  if (booking.status === "cancelled") return { kind: "cancelled" };
  if (booking.status !== "confirmed" || booking.externalId === null) {
    return { kind: "not_cancellable" };
  }
  if (booking.start.epochMilliseconds <= deps.now().epochMilliseconds) {
    return { kind: "started" };
  }

  const adapter = adapters.find((a) => a.clubId === booking.clubId);
  const { clubName } = booking;
  if (!adapter) return { kind: "unanswered", clubName };

  let result;
  try {
    result = await adapter.cancel(booking.externalId);
  } catch (error) {
    log(`${booking.clubId}: cancelling failed: ${describeError(error)}`);
    return { kind: "unanswered", clubName };
  }
  if (result.kind !== "cancelled") {
    log(`${booking.clubId}: cancel refused: ${result.kind}`);
    return { kind: "refused", clubName };
  }
  // False only when another request cancelled it first: still cancelled.
  await markCancelled(db, booking.id);
  return { kind: "cancelled" };
}
