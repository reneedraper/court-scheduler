// The one model every club adapter speaks. Nothing outside src/clubs/
// should know which club API it is talking to.
//
// Expected business outcomes (slot taken, member exists, rejected) are
// returned as results, so callers must handle each one. Problems with the
// club itself (timeout, server error, malformed data) are thrown as
// ClubError (see ./errors.ts), so they all flow to one place.
import type { Temporal } from "temporal-polyfill";

import type { E164 } from "@/features/identity/phone";

export const SPORTS = ["tennis", "pickleball"] as const;
export type Sport = (typeof SPORTS)[number];

/** A club's sport name as ours, or null for a sport we don't offer. */
export function parseSport(value: string): Sport | null {
  return (SPORTS as readonly string[]).includes(value)
    ? (value as Sport)
    : null;
}

/** Anything a club calls other than "cancelled" keeps the court taken. */
export function parseBookingStatus(value: string): "active" | "cancelled" {
  return value === "cancelled" ? "cancelled" : "active";
}

/** A bookable time on one court. Times are instants (UTC-safe). */
export interface OpenSlot {
  /** The club's own court id, as text ("A-T1", "2"). */
  courtId: string;
  courtName: string;
  /** True when the court is lined for more than one sport. */
  sharedCourt: boolean;
  sport: Sport;
  /** The club's own reservation type or activity code. */
  activity: string;
  start: Temporal.Instant;
  end: Temporal.Instant;
}

/** A member record at one club. */
export interface ClubMember {
  /** The club's own id, as text ("mb_7d1w5k", "20002"). */
  externalId: string;
  firstName: string;
  lastName: string;
  /** Exactly as the club returned it. */
  phoneRaw: string;
  /** Null when the club's phone can't be parsed. */
  phoneE164: E164 | null;
  email: string | null;
  /** YYYY-MM-DD, or null when the club doesn't know it. */
  birthDate: string | null;
}

export interface NewMember {
  firstName: string;
  lastName: string;
  phone: E164;
  email?: string;
  /** YYYY-MM-DD */
  birthDate?: string;
}

export type CreateMemberResult =
  | { kind: "created"; member: ClubMember }
  /** The club already has this person (Northside's duplicate guard). */
  | { kind: "exists"; externalId: string }
  /** The club refused the details, e.g. an invalid phone number. */
  | { kind: "rejected"; reason: string; message: string };

export interface BookRequest {
  courtId: string;
  activity: string;
  start: Temporal.Instant;
  end: Temporal.Instant;
  memberExternalId: string;
}

/** A booking as the club reports it. */
export interface ClubBooking {
  externalId: string;
  courtId: string;
  activity: string;
  start: Temporal.Instant;
  end: Temporal.Instant;
  /** Anything the club calls other than cancelled counts as active. */
  status: "active" | "cancelled";
}

export type BookResult =
  | { kind: "booked"; booking: ClubBooking }
  | {
      kind: "slot_taken";
      /**
       * Set when we booked, found we had lost a race, and then could not
       * cancel our own booking. The caller must flag it for reconciliation.
       */
      orphanedExternalId?: string;
    }
  /** The club refused for another reason; `reason` is its own code. */
  | { kind: "rejected"; reason: string; message: string };

export type CancelResult =
  | { kind: "cancelled" }
  | { kind: "not_found" }
  /** Riverside: the reservation belongs to another member. */
  | { kind: "forbidden" };

export interface ClubAdapter {
  readonly clubId: string;

  /** Open slots for one sport on one club-local date, starting after `now`. */
  getOpenSlots(
    date: Temporal.PlainDate,
    sport: Sport,
    now: Temporal.Instant,
  ): Promise<OpenSlot[]>;

  findMembersByPhone(phone: E164): Promise<ClubMember[]>;
  getMember(externalId: string): Promise<ClubMember | null>;
  createMember(input: NewMember): Promise<CreateMemberResult>;

  /**
   * Books a slot. Throws ClubError with kind "unknown_outcome" when the
   * club may or may not have booked it (timeout, server error): the caller
   * must check with getBookings before saying either way.
   */
  book(request: BookRequest): Promise<BookResult>;

  /**
   * Bookings on one club-local date that we can see. Northside lists only
   * bookings made with our key; Riverside lists every reservation. Callers
   * match on externalId.
   */
  getBookings(date: Temporal.PlainDate): Promise<ClubBooking[]>;

  /** Cancels a booking. Safe to repeat at both clubs. */
  cancel(externalId: string): Promise<CancelResult>;
}
