import "server-only";

import type { Temporal } from "temporal-polyfill";

import type { Sport } from "@/clubs/adapter";

export interface BookingRequest {
  /** Our person, signed in with a verified phone. */
  personId: string;
  sport: Sport;
  start: Temporal.Instant;
  end: Temporal.Instant;
  /** A member number they typed (either club), to match them by. */
  memberId?: string;
}

export type BookingOutcome =
  /** STUB: booking isn't built yet, so nothing was booked anywhere. */
  { kind: "not_built" };

/**
 * STUB, NOT BUILT YET: books nothing and calls no club.
 *
 * Still to come here (decisions.md): re-check the time live, match the
 * person to club members (member id, phone, name, birth date), choose the
 * club and court, then hold → book at the club → confirm, falling back to
 * other candidates when one is taken, and "Confirming with <club>…" when
 * the outcome is unknown. Until then the /book page says plainly that
 * nothing was booked.
 */
export async function requestBooking(
  request: BookingRequest,
): Promise<BookingOutcome> {
  void request;
  return { kind: "not_built" };
}
