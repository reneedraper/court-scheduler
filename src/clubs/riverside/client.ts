import "server-only";

import { z } from "zod";

import {
  clubFetch,
  parseBody,
  unexpectedStatus,
  type ClubHttpConfig,
} from "../http";

// Schemas list only the fields we use (tolerant reader).

/** An ISO 8601 timestamp with an offset, e.g. 2026-12-17T07:00:00-07:00. */
const timestamp = z.iso.datetime({ offset: true });
/** "07:00" */
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const facilitySchema = z.object({
  timezone: z.string(),
  courts: z.array(
    z.object({
      courtNumber: z.number().int(),
      lines: z.array(z.string()),
    }),
  ),
  /** Keyed by lowercase day name ("monday"). A missing day means closed. */
  hours: z.record(z.string(), z.object({ open: clockTime, close: clockTime })),
});
export type RiversideFacility = z.infer<typeof facilitySchema>;

const activitySchema = z.object({
  code: z.string(),
  length: z.number().int().positive(),
});

export const riversideReservationSchema = z.object({
  reservationId: z.number().int(),
  courtNumber: z.number().int(),
  activity: z.string(),
  start: timestamp,
  length: z.number().int().positive(),
  status: z.string(),
});
export type RiversideReservation = z.infer<typeof riversideReservationSchema>;

export const riversideMemberSchema = z.object({
  memberNumber: z.number().int(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string(),
  email: z.string().nullish(),
  // A date that isn't one (a front-desk typo) counts as unknown: it would
  // otherwise fail the date column, and with it every member sync.
  dateOfBirth: z.iso.date().nullish().catch(null),
  updatedAt: timestamp,
});
export type RiversideMember = z.infer<typeof riversideMemberSchema>;

const errorSchema = z.object({
  reason: z.string(),
  detail: z.string().optional(),
});
export type RiversideError = z.infer<typeof errorSchema>;

export interface RiversideConfig {
  clubId: string;
  baseUrl: string;
  apiKey: string;
}

/** Thin, typed wrapper over Riverside's HTTP API. No translation here. */
export function createRiversideClient({
  clubId,
  baseUrl,
  apiKey,
}: RiversideConfig) {
  const http: ClubHttpConfig = {
    clubId,
    baseUrl,
    headers: { "X-Api-Key": apiKey },
  };

  function expectOk(status: number, what: string): void {
    if (status !== 200) throw unexpectedStatus(clubId, status, what);
  }

  function readError(body: unknown, what: string): RiversideError {
    return parseBody(clubId, errorSchema, body, `${what} error`);
  }

  return {
    async getFacility() {
      const { status, body } = await clubFetch(http, "GET", "/v1/facility");
      expectOk(status, "facility");
      return parseBody(clubId, facilitySchema, body, "facility");
    },

    async listActivities() {
      const { status, body } = await clubFetch(http, "GET", "/v1/activities");
      expectOk(status, "activities");
      return parseBody(
        clubId,
        z.object({ activities: z.array(activitySchema) }),
        body,
        "activities",
      ).activities;
    },

    /** Every reservation on every court, including cancelled ones. */
    async getSchedule(date: string) {
      const query = new URLSearchParams({ date });
      const { status, body } = await clubFetch(
        http,
        "GET",
        `/v1/schedule?${query}`,
      );
      expectOk(status, "schedule");
      return parseBody(
        clubId,
        z.object({ reservations: z.array(riversideReservationSchema) }),
        body,
        "schedule",
      ).reservations;
    },

    /** One page of members, oldest change first. */
    async listMembers(params: {
      updatedSince?: string;
      page: number;
      pageSize: number;
    }) {
      const query = new URLSearchParams({
        page: String(params.page),
        pageSize: String(params.pageSize),
        ...(params.updatedSince ? { updatedSince: params.updatedSince } : {}),
      });
      const { status, body } = await clubFetch(
        http,
        "GET",
        `/v1/members?${query}`,
      );
      expectOk(status, "members");
      return parseBody(
        clubId,
        z.object({
          members: z.array(riversideMemberSchema),
          hasMore: z.boolean(),
        }),
        body,
        "members",
      );
    },

    async getMember(memberNumber: number) {
      const { status, body } = await clubFetch(
        http,
        "GET",
        `/v1/members/${memberNumber}`,
      );
      if (status === 404) return null;
      expectOk(status, "member");
      return parseBody(clubId, riversideMemberSchema, body, "member");
    },

    async createMember(input: {
      firstName: string;
      lastName: string;
      phone: string;
      email?: string;
      dateOfBirth?: string;
    }) {
      const { status, body } = await clubFetch(
        http,
        "POST",
        "/v1/members",
        input,
      );
      if (status === 201) {
        return {
          ok: true as const,
          member: parseBody(clubId, riversideMemberSchema, body, "new member"),
        };
      }
      return {
        ok: false as const,
        status,
        error: readError(body, "create member"),
      };
    },

    async createReservation(input: {
      courtNumber: number;
      activity: string;
      start: string;
      length: number;
      memberNumber: number;
    }) {
      const { status, body } = await clubFetch(
        http,
        "POST",
        "/v1/reservations",
        input,
      );
      if (status === 201) {
        return {
          ok: true as const,
          reservation: parseBody(
            clubId,
            riversideReservationSchema,
            body,
            "new reservation",
          ),
        };
      }
      return {
        ok: false as const,
        status,
        error: readError(body, "create reservation"),
      };
    },

    /** 200 cancelled (also when already cancelled), 403 someone else's, 404 unknown. */
    async cancelReservation(reservationId: number) {
      const { status } = await clubFetch(
        http,
        "POST",
        `/v1/reservations/${reservationId}/cancel`,
      );
      if (status === 200 || status === 403 || status === 404) return status;
      throw unexpectedStatus(clubId, status, "cancel reservation");
    },
  };
}

export type RiversideClient = ReturnType<typeof createRiversideClient>;
