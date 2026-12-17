import "server-only";

import { Temporal } from "temporal-polyfill";

import { loadClubAdapters, loadClubSummaries } from "@/clubs/load";
import { db } from "@/db/client";
import { createCircuitBreaker } from "@/features/availability/circuit-breaker-service";

import { findGuardrail, type Guardrail } from "./ledger-service";
import {
  cancelMyBooking,
  syncMyBookings,
  type CancelOutcome,
  type MyBookings,
} from "./my-bookings-service";
import { linkMemberNumber } from "./member-service";
import {
  checkBooking,
  runBookingSaga,
  type BookingOutcome,
  type BookingRequest,
  type CheckOutcome,
  type SagaDeps,
} from "./saga-service";

export type {
  BookingOutcome,
  BookingRequest,
  CancelOutcome,
  CheckOutcome,
  Guardrail,
  MyBookings,
};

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

/** What would stop the person booking this time, if anything. */
export async function checkGuardrail(
  personId: string,
  start: Temporal.Instant,
  end: Temporal.Instant,
): Promise<Guardrail | null> {
  return findGuardrail(db, personId, start, end, Temporal.Now.instant());
}

/** The signed-in person's bookings, synced with the clubs. */
export async function loadMyBookings(personId: string): Promise<MyBookings> {
  return syncMyBookings(await appDeps(), personId);
}

/** Cancels one of the signed-in person's bookings at the club. */
export async function cancelBooking(
  personId: string,
  bookingId: string,
): Promise<CancelOutcome> {
  return cancelMyBooking(await appDeps(), personId, bookingId);
}

/** Links the record behind a member number typed at sign-in, at every club. */
export async function rememberMemberNumber(
  personId: string,
  memberId: string,
): Promise<void> {
  await linkMemberNumber(db, await loadClubAdapters(), personId, memberId);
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
