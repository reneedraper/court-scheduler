import "server-only";

import { Temporal } from "temporal-polyfill";

import { toE164, toNationalDigits, type E164 } from "@/features/identity/phone";

import {
  parseBookingStatus,
  type ClubAdapter,
  type ClubBooking,
  type ClubMember,
  type Sport,
} from "../adapter";
import { computeOpenSlots, overlaps } from "./availability";
import {
  createRiversideClient,
  type RiversideClient,
  type RiversideConfig,
  type RiversideMember,
  type RiversideReservation,
} from "./client";

/**
 * Riverside activities don't say which sport they are, so we map codes
 * ourselves. Unknown codes are left out: hiding a new activity is safer
 * than guessing its sport. Parsing labels ("Pickleball (45 min)") was
 * rejected because it breaks when someone renames an activity.
 */
export const ACTIVITY_SPORTS: Record<string, Sport> = {
  TN: "tennis",
  PB: "pickleball",
  PB90: "pickleball",
};

/** Riverside has no member search; this finds members in our synced copy. */
export interface RiversideMemberStore {
  findByPhone(phone: E164): Promise<ClubMember[]>;
}

export interface RiversideAdapterConfig extends RiversideConfig {
  /** IANA zone, from the clubs row (filled from GET /v1/facility). */
  timeZone: string;
}

/**
 * Riverside Sports Center: we compute open slots ourselves, find members
 * in our synced copy, and check for conflicts around every booking,
 * because Riverside accepts double and overlapping bookings (tested
 * 2026-12-15).
 */
export function createRiversideAdapter(
  config: RiversideAdapterConfig,
  deps: { members: RiversideMemberStore; client?: RiversideClient },
): ClubAdapter {
  const { clubId, timeZone } = config;
  const client = deps.client ?? createRiversideClient(config);

  async function activeReservations(date: Temporal.PlainDate) {
    const reservations = await client.getSchedule(date.toString());
    return reservations
      .map(toClubBooking)
      .filter((booking) => booking.status === "active");
  }

  return {
    clubId,

    async getOpenSlots(date, sport, now) {
      const [facility, activities, schedule] = await Promise.all([
        client.getFacility(),
        client.listActivities(),
        client.getSchedule(date.toString()),
      ]);
      return computeOpenSlots(
        {
          date,
          timeZone: facility.timezone,
          hours: facility.hours,
          courts: facility.courts,
          activities: activities.flatMap((activity) => {
            const activitySport = ACTIVITY_SPORTS[activity.code];
            return activitySport ? [{ ...activity, sport: activitySport }] : [];
          }),
          reservations: schedule.map((r) => {
            const booking = toClubBooking(r);
            return {
              courtNumber: r.courtNumber,
              start: booking.start,
              end: booking.end,
              status: booking.status,
            };
          }),
        },
        sport,
        now,
      );
    },

    findMembersByPhone(phone) {
      return deps.members.findByPhone(phone);
    },

    async getMember(externalId) {
      const memberNumber = parseId(externalId);
      if (memberNumber === null) return null;
      const member = await client.getMember(memberNumber);
      return member ? toClubMember(member) : null;
    },

    async createMember(input) {
      // Riverside has no duplicate guard: callers must check first.
      const result = await client.createMember({
        firstName: input.firstName,
        lastName: input.lastName,
        phone: formatUsPhone(input.phone),
        email: input.email,
        dateOfBirth: input.birthDate,
      });
      if (result.ok) {
        return { kind: "created", member: toClubMember(result.member) };
      }
      return {
        kind: "rejected",
        reason: result.error.reason,
        message: result.error.detail ?? "",
      };
    },

    async book(request) {
      const courtNumber = parseId(request.courtId);
      const memberNumber = parseId(request.memberExternalId);
      if (courtNumber === null || memberNumber === null) {
        return {
          kind: "rejected",
          reason: "invalid_id",
          message: "not a Riverside id",
        };
      }
      const start = request.start.toZonedDateTimeISO(timeZone);
      const date = start.toPlainDate();
      const conflictsWith = (booking: ClubBooking) =>
        booking.courtId === request.courtId &&
        overlaps(request.start, request.end, booking.start, booking.end);

      // 1. Riverside never refuses a conflict, so look first.
      if ((await activeReservations(date)).some(conflictsWith)) {
        return { kind: "slot_taken" };
      }

      // 2. Book.
      const created = await client.createReservation({
        courtNumber,
        activity: request.activity,
        start: start.toString({ timeZoneName: "never" }),
        length: request.start.until(request.end).total("minutes"),
        memberNumber,
      });
      if (!created.ok) {
        return {
          kind: "rejected",
          reason: created.error.reason,
          message: created.error.detail ?? "",
        };
      }
      const ours = toClubBooking(created.reservation);

      // 3. Look again. An overlapping reservation with a lower id was made
      // first, so we lost the race: cancel ours. Ids rising over time is
      // what the data shows, not something Riverside documents. If this
      // check itself fails, we keep the booking: it did succeed.
      let after: ClubBooking[];
      try {
        after = await activeReservations(date);
      } catch {
        return { kind: "booked", booking: ours };
      }
      const lostTo = after.some(
        (booking) =>
          booking.externalId !== ours.externalId &&
          Number(booking.externalId) < Number(ours.externalId) &&
          conflictsWith(booking),
      );
      if (!lostTo) return { kind: "booked", booking: ours };

      try {
        const status = await client.cancelReservation(
          created.reservation.reservationId,
        );
        if (status === 200) return { kind: "slot_taken" };
      } catch {
        // Fall through: our booking may still be live at the club.
      }
      return { kind: "slot_taken", orphanedExternalId: ours.externalId };
    },

    async getBookings(date) {
      const reservations = await client.getSchedule(date.toString());
      return reservations.map(toClubBooking);
    },

    async cancel(externalId) {
      const reservationId = parseId(externalId);
      if (reservationId === null) return { kind: "not_found" };
      const status = await client.cancelReservation(reservationId);
      if (status === 200) return { kind: "cancelled" };
      return status === 403 ? { kind: "forbidden" } : { kind: "not_found" };
    },
  };
}

/** Riverside ids are positive integers; we store them as text. */
function parseId(value: string): number | null {
  return /^[1-9]\d*$/.test(value) ? Number(value) : null;
}

/** "303-555-0142": the format most of Riverside's front-desk entries use. */
function formatUsPhone(phone: E164): string {
  const d = toNationalDigits(phone);
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

export function toClubMember(member: RiversideMember): ClubMember {
  return {
    externalId: String(member.memberNumber),
    firstName: member.firstName,
    lastName: member.lastName,
    phoneRaw: member.phone,
    phoneE164: toE164(member.phone),
    email: member.email ?? null,
    birthDate: member.dateOfBirth ?? null,
  };
}

function toClubBooking(reservation: RiversideReservation): ClubBooking {
  const start = Temporal.Instant.from(reservation.start);
  return {
    externalId: String(reservation.reservationId),
    courtId: String(reservation.courtNumber),
    activity: reservation.activity,
    start,
    end: start.add({ minutes: reservation.length }),
    status: parseBookingStatus(reservation.status),
  };
}
