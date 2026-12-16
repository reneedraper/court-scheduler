import "server-only";

import { Temporal } from "temporal-polyfill";

import { loadClubAdapters, loadClubSummaries } from "@/clubs/load";
import { db } from "@/db/client";
import { createCircuitBreaker } from "@/features/availability/circuit-breaker-service";

import {
  checkBooking,
  runBookingSaga,
  type BookingOutcome,
  type BookingRequest,
  type CheckOutcome,
  type SagaDeps,
} from "./saga-service";

export type { BookingOutcome, BookingRequest, CheckOutcome };

/** The app's wiring: every enabled club, the shared breaker, the real clock. */
export async function requestBooking(
  request: BookingRequest,
): Promise<BookingOutcome> {
  return runBookingSaga(await appDeps(), request);
}

/** Settles a pending booking for the signed-in person. */
export async function checkBookingStatus(
  personId: string,
  bookingId: string,
): Promise<CheckOutcome> {
  return checkBooking(await appDeps(), personId, bookingId);
}

async function appDeps(): Promise<SagaDeps> {
  const [adapters, clubs] = await Promise.all([
    loadClubAdapters(),
    loadClubSummaries(),
  ]);
  return {
    db,
    adapters,
    clubs,
    breaker: createCircuitBreaker(db),
    now: () => Temporal.Now.instant(),
  };
}
