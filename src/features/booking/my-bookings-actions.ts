"use server";

import { z } from "zod";

import { getCurrentPerson } from "@/features/identity/current-person";

import { cancelBooking, type CancelOutcome } from "./booking-service";
import { describeError } from "@/lib/describe-error";

export type CancelState = { ok: true } | { ok: false; error: string };

/**
 * Cancels one of the signed-in person's bookings. A server action is a
 * public endpoint, so the id is checked and the booking must be theirs
 * (cancelMyBooking looks it up by person).
 */
export async function cancelBookingAction(
  bookingId: string,
): Promise<CancelState> {
  const id = z.uuid().safeParse(bookingId);
  if (!id.success) return { ok: false, error: message({ kind: "not_found" }) };
  const person = await getCurrentPerson();
  if (!person) {
    return { ok: false, error: "Your session ended. Sign in again to cancel." };
  }

  const outcome = await cancelBooking(person.id, id.data).catch(
    (error: unknown): CancelOutcome => {
      console.error("cancelling a booking failed", describeError(error));
      return { kind: "unanswered", clubName: "The club" };
    },
  );
  if (outcome.kind === "cancelled") return { ok: true };
  return { ok: false, error: message(outcome) };
}

function message(outcome: Exclude<CancelOutcome, { kind: "cancelled" }>) {
  switch (outcome.kind) {
    case "not_found":
      return "We couldn’t find that booking. Reload the page and try again.";
    case "not_cancellable":
      return "Only confirmed bookings can be cancelled.";
    case "started":
      return "It has already started, so it can’t be cancelled.";
    case "refused":
      return `${outcome.clubName} wouldn’t cancel it, so it’s still booked. Call the club to cancel.`;
    case "unanswered":
      return `${outcome.clubName} didn’t answer, so it’s still booked. Try again in a minute.`;
  }
}
