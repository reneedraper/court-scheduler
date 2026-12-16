import "server-only";

import { Temporal } from "temporal-polyfill";

import { toE164, toNationalDigits } from "@/features/identity/phone";

import {
  parseBookingStatus,
  parseSport,
  type ClubAdapter,
  type ClubBooking,
  type ClubMember,
} from "../adapter";
import {
  createNorthsideClient,
  type NorthsideBooking,
  type NorthsideClient,
  type NorthsideConfig,
  type NorthsideMember,
} from "./client";

/**
 * Northside Racquet Club: a thin translation. It has an availability
 * endpoint, member search, a duplicate-member guard and a 409 for a
 * taken court, so the club does most of the work.
 */
export function createNorthsideAdapter(
  config: NorthsideConfig,
  client: NorthsideClient = createNorthsideClient(config),
): ClubAdapter {
  const { clubId } = config;

  return {
    clubId,

    async getOpenSlots(date, sport, now) {
      // Availability only needs the types, so court names load alongside
      // it instead of holding it up.
      const [courts, perType] = await Promise.all([
        client.listCourts(),
        client.listReservationTypes().then((types) =>
          Promise.all(
            types
              .filter((type) => parseSport(type.sport) === sport)
              .map(async (type) => ({
                type,
                slots: await client.getAvailability(date.toString(), type.id),
              })),
          ),
        ),
      ]);
      const courtsById = new Map(courts.map((court) => [court.id, court]));

      return perType.flatMap(({ type, slots }) =>
        slots.flatMap((slot) => {
          const court = courtsById.get(slot.courtId);
          const start = Temporal.Instant.from(slot.start);
          // Skip slots on courts we don't know and slots already started.
          if (!court || Temporal.Instant.compare(start, now) <= 0) return [];
          return [
            {
              courtId: court.id,
              courtName: court.name,
              sharedCourt: false, // every Northside court has one sport
              sport,
              activity: type.id,
              start,
              end: Temporal.Instant.from(slot.end),
            },
          ];
        }),
      );
    },

    async findMembersByPhone(phone) {
      const members = await client.searchMembersByPhone(
        toNationalDigits(phone),
      );
      return members.map(toClubMember);
    },

    async getMember(externalId) {
      const member = await client.getMember(externalId);
      return member ? toClubMember(member) : null;
    },

    async createMember(input) {
      const result = await client.createMember({
        firstName: input.firstName,
        lastName: input.lastName,
        phone: toNationalDigits(input.phone),
        email: input.email,
        birthDate: input.birthDate,
      });
      if (result.ok)
        return { kind: "created", member: toClubMember(result.member) };
      if (result.status === 409 && result.error.memberId) {
        return { kind: "exists", externalId: result.error.memberId };
      }
      return {
        kind: "rejected",
        reason: result.error.code,
        message: result.error.message ?? "",
      };
    },

    async book(request) {
      const result = await client.createBooking({
        courtId: request.courtId,
        typeId: request.activity,
        start: request.start.toString(),
        memberId: request.memberExternalId,
      });
      if (result.ok)
        return { kind: "booked", booking: toClubBooking(result.booking) };
      if (result.status === 409) return { kind: "slot_taken" };
      return {
        kind: "rejected",
        reason: result.error.code,
        message: result.error.message ?? "",
      };
    },

    async getBookings(date) {
      const bookings = await client.listBookings(date.toString());
      return bookings.map(toClubBooking);
    },

    async cancel(externalId) {
      const status = await client.cancelBooking(externalId);
      return status === 204 ? { kind: "cancelled" } : { kind: "not_found" };
    },
  };
}

function toClubMember(member: NorthsideMember): ClubMember {
  return {
    externalId: member.id,
    firstName: member.firstName,
    lastName: member.lastName,
    phoneRaw: member.phone,
    phoneE164: toE164(member.phone),
    email: member.email ?? null,
    birthDate: member.birthDate ?? null,
  };
}

function toClubBooking(booking: NorthsideBooking): ClubBooking {
  return {
    externalId: booking.id,
    courtId: booking.courtId,
    activity: booking.typeId,
    start: Temporal.Instant.from(booking.start),
    end: Temporal.Instant.from(booking.end),
    status: parseBookingStatus(booking.status),
  };
}
