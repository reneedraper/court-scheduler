import "server-only";

import { z } from "zod";

import {
  clubFetch,
  parseBody,
  unexpectedStatus,
  type ClubHttpConfig,
} from "../http";

// Schemas list only the fields we use (tolerant reader).

/** An ISO 8601 timestamp with Z or an offset. */
const timestamp = z.iso.datetime({ offset: true });

const courtSchema = z.object({
  id: z.string(),
  name: z.string(),
  sport: z.string(),
});

const reservationTypeSchema = z.object({
  id: z.string(),
  durationMinutes: z.number().int().positive(),
  sport: z.string(),
});

const slotSchema = z.object({
  courtId: z.string(),
  start: timestamp,
  end: timestamp,
});

export const northsideBookingSchema = z.object({
  id: z.string(),
  courtId: z.string(),
  typeId: z.string(),
  start: timestamp,
  end: timestamp,
  status: z.string(),
});
export type NorthsideBooking = z.infer<typeof northsideBookingSchema>;

export const northsideMemberSchema = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string(),
  email: z.string().nullish(),
  birthDate: z.string().nullish(),
});
export type NorthsideMember = z.infer<typeof northsideMemberSchema>;

const errorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string().optional(),
    memberId: z.string().optional(),
  }),
});
export type NorthsideError = z.infer<typeof errorSchema>["error"];

export interface NorthsideConfig {
  clubId: string;
  baseUrl: string;
  apiKey: string;
}

/** Thin, typed wrapper over Northside's HTTP API. No translation here. */
export function createNorthsideClient({
  clubId,
  baseUrl,
  apiKey,
}: NorthsideConfig) {
  const http: ClubHttpConfig = {
    clubId,
    baseUrl,
    headers: { Authorization: `Bearer ${apiKey}` },
  };

  function expectOk(status: number, what: string): void {
    if (status !== 200) throw unexpectedStatus(clubId, status, what);
  }

  function readError(body: unknown, what: string): NorthsideError {
    return parseBody(clubId, errorSchema, body, `${what} error`).error;
  }

  return {
    async listCourts() {
      const { status, body } = await clubFetch(http, "GET", "/courts");
      expectOk(status, "courts");
      return parseBody(
        clubId,
        z.object({ courts: z.array(courtSchema) }),
        body,
        "courts",
      ).courts;
    },

    async listReservationTypes() {
      const { status, body } = await clubFetch(
        http,
        "GET",
        "/reservation-types",
      );
      expectOk(status, "reservation types");
      return parseBody(
        clubId,
        z.object({ reservationTypes: z.array(reservationTypeSchema) }),
        body,
        "reservation types",
      ).reservationTypes;
    },

    async getAvailability(date: string, typeId: string) {
      const query = new URLSearchParams({ date, typeId });
      const { status, body } = await clubFetch(
        http,
        "GET",
        `/availability?${query}`,
      );
      expectOk(status, "availability");
      return parseBody(
        clubId,
        z.object({ slots: z.array(slotSchema) }),
        body,
        "availability",
      ).slots;
    },

    /** `phone` matches on digits, so any common US format works. */
    async searchMembersByPhone(phone: string) {
      const query = new URLSearchParams({ phone });
      const { status, body } = await clubFetch(
        http,
        "GET",
        `/members?${query}`,
      );
      expectOk(status, "member search");
      return parseBody(
        clubId,
        z.object({ members: z.array(northsideMemberSchema) }),
        body,
        "member search",
      ).members;
    },

    async getMember(memberId: string) {
      const { status, body } = await clubFetch(
        http,
        "GET",
        `/members/${encodeURIComponent(memberId)}`,
      );
      if (status === 404) return null;
      expectOk(status, "member");
      return parseBody(clubId, northsideMemberSchema, body, "member");
    },

    async createMember(input: {
      firstName: string;
      lastName: string;
      phone: string;
      email?: string;
      birthDate?: string;
    }) {
      const { status, body } = await clubFetch(http, "POST", "/members", input);
      if (status === 201) {
        return {
          ok: true as const,
          member: parseBody(clubId, northsideMemberSchema, body, "new member"),
        };
      }
      return {
        ok: false as const,
        status,
        error: readError(body, "create member"),
      };
    },

    async createBooking(input: {
      courtId: string;
      typeId: string;
      start: string;
      memberId: string;
    }) {
      const { status, body } = await clubFetch(
        http,
        "POST",
        "/bookings",
        input,
      );
      if (status === 201) {
        return {
          ok: true as const,
          booking: parseBody(
            clubId,
            northsideBookingSchema,
            body,
            "new booking",
          ),
        };
      }
      return {
        ok: false as const,
        status,
        error: readError(body, "create booking"),
      };
    },

    async listBookings(date: string) {
      const query = new URLSearchParams({ date });
      const { status, body } = await clubFetch(
        http,
        "GET",
        `/bookings?${query}`,
      );
      expectOk(status, "bookings");
      return parseBody(
        clubId,
        z.object({ bookings: z.array(northsideBookingSchema) }),
        body,
        "bookings",
      ).bookings;
    },

    /** Returns the HTTP status: 204 cancelled (also when already cancelled), 404 unknown. */
    async cancelBooking(bookingId: string) {
      const { status } = await clubFetch(
        http,
        "DELETE",
        `/bookings/${encodeURIComponent(bookingId)}`,
      );
      if (status === 204 || status === 404) return status;
      throw unexpectedStatus(clubId, status, "cancel booking");
    },
  };
}

export type NorthsideClient = ReturnType<typeof createNorthsideClient>;
