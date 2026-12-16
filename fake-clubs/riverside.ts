// Fake Riverside Sports Center, from riversidesportscenter.yaml and what
// the real API did (read-only calls and test bookings, 2026-12-15).
//
// Real behavior copied: X-Api-Key auth; local times with an offset; NO
// conflict check (double and overlapping reservations both succeed); the
// schedule lists everyone's reservations, cancelled ones included, without
// member numbers; starts on 15-minute marks (400 invalid_start); the whole
// reservation inside opening hours (400 outside_hours); length must match
// the activity (422 length_mismatch); cancel is idempotent (200) and keeps
// the reservation on the schedule; dates outside 7 days back to 90 ahead
// are a 400 date_out_of_range; no duplicate-member guard; members keep the
// phone exactly as entered; reservation ids rise over time.
//
// Guessed (the spec names no code): unauthorized, not_found, forbidden,
// invalid_request, unknown_court, unknown_activity, unknown_member. Cancel
// answers 403 for a reservation made with another key (the front desk);
// the spec only says "belongs to another member".
import { readFileSync } from "node:fs";

import { Temporal } from "temporal-polyfill";

import {
  dateInRange,
  isRecord,
  parseDate,
  parseInstantWithOffset,
  type Clock,
  type FakeClub,
  type FakeRequest,
  type FakeResponse,
} from "./core.ts";

interface Facility {
  name: string;
  timezone: string;
  courts: { courtNumber: number; surface: string; lines: string[] }[];
  hours: Record<string, { open: string; close: string }>;
}

interface Activity {
  code: string;
  label: string;
  length: number;
}

interface Member {
  memberNumber: number;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  dateOfBirth: string | null;
  createdAt: string;
  updatedAt: string;
}

interface Reservation {
  reservationId: number;
  courtNumber: number;
  activity: string;
  start: Temporal.Instant;
  length: number;
  status: "booked" | "cancelled";
  memberNumber: number;
  key: string;
}

const FRONT_DESK = "\0front-desk";

function fixture<T>(name: string): T {
  const url = new URL(
    `../src/clubs/riverside/__fixtures__/${name}`,
    import.meta.url,
  );
  return JSON.parse(readFileSync(url, "utf8")) as T;
}

/** Recorded from the real club. */
const FACILITY = fixture<Facility>("facility.json");
const ACTIVITIES = fixture<{ activities: Activity[] }>(
  "activities.json",
).activities;
const SEED_MEMBERS = fixture<{ members: Member[] }>(
  "members-page-1.json",
).members;
const TIME_ZONE = FACILITY.timezone;
/** Just past the ids we created at the real club. */
const FIRST_RESERVATION_ID = 102943;

const DAY_NAMES = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export function createFakeRiverside(options: {
  apiKey: string;
  clock: Clock;
}): FakeClub {
  const { apiKey, clock } = options;
  let members: Member[] = [];
  let reservations: Reservation[] = [];
  let nextReservationId = FIRST_RESERVATION_ID;
  let nextMemberNumber = 0;

  function reset(): void {
    members = SEED_MEMBERS.map((member) => ({ ...member }));
    reservations = [];
    nextReservationId = FIRST_RESERVATION_ID;
    nextMemberNumber = Math.max(...members.map((m) => m.memberNumber)) + 1;
  }
  reset();

  function today(): Temporal.PlainDate {
    return clock.now().toZonedDateTimeISO(TIME_ZONE).toPlainDate();
  }

  function local(instant: Temporal.Instant): string {
    return instant
      .toZonedDateTimeISO(TIME_ZONE)
      .toString({ timeZoneName: "never", smallestUnit: "second" });
  }

  function listMembers(query: URLSearchParams): FakeResponse {
    const page = Number(query.get("page") ?? "1");
    const pageSize = Number(query.get("pageSize") ?? "50");
    if (!Number.isInteger(page) || page < 1) {
      return fail(400, "invalid_request", "page must be 1 or more");
    }
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      return fail(400, "invalid_request", "pageSize must be 1 to 100");
    }
    const sinceText = query.get("updatedSince");
    const since = sinceText === null ? null : parseInstantWithOffset(sinceText);
    if (sinceText !== null && !since) {
      return fail(
        400,
        "invalid_request",
        "updatedSince must be a date-time with an offset",
      );
    }
    const changed = members
      .filter(
        (m) =>
          !since ||
          Temporal.Instant.compare(Temporal.Instant.from(m.updatedAt), since) >
            0,
      )
      .sort(
        (a, b) =>
          Temporal.Instant.compare(
            Temporal.Instant.from(a.updatedAt),
            Temporal.Instant.from(b.updatedAt),
          ) || a.memberNumber - b.memberNumber,
      );
    const from = (page - 1) * pageSize;
    return {
      status: 200,
      body: {
        members: changed.slice(from, from + pageSize),
        page,
        pageSize,
        hasMore: changed.length > from + pageSize,
      },
    };
  }

  function createMember(body: unknown): FakeResponse {
    if (!isRecord(body))
      return fail(400, "invalid_request", "body must be a JSON object");
    const { firstName, lastName, phone, email, dateOfBirth } = body;
    if (
      typeof firstName !== "string" ||
      typeof lastName !== "string" ||
      typeof phone !== "string" ||
      firstName.trim() === "" ||
      lastName.trim() === "" ||
      phone.trim() === ""
    ) {
      return fail(
        400,
        "invalid_request",
        "firstName, lastName and phone are required",
      );
    }
    if (
      dateOfBirth !== undefined &&
      (typeof dateOfBirth !== "string" || !parseDate(dateOfBirth))
    ) {
      return fail(400, "invalid_request", "dateOfBirth must be YYYY-MM-DD");
    }
    const now = local(clock.now());
    const member: Member = {
      memberNumber: nextMemberNumber++,
      firstName,
      lastName,
      phone, // As entered: Riverside doesn't normalize.
      email: typeof email === "string" ? email : null,
      dateOfBirth: typeof dateOfBirth === "string" ? dateOfBirth : null,
      createdAt: now,
      updatedAt: now,
    };
    members.push(member);
    return { status: 201, body: member };
  }

  function getSchedule(query: URLSearchParams): FakeResponse {
    const date = parseDate(query.get("date"));
    if (!date) return fail(400, "invalid_request", "date is required");
    if (!dateInRange(date, today())) {
      return fail(
        400,
        "date_out_of_range",
        "date must be within 7 days back and 90 days ahead",
      );
    }
    const onDate = reservations
      .filter((r) =>
        r.start.toZonedDateTimeISO(TIME_ZONE).toPlainDate().equals(date),
      )
      .sort(
        (a, b) =>
          a.courtNumber - b.courtNumber ||
          Temporal.Instant.compare(a.start, b.start) ||
          a.reservationId - b.reservationId,
      );
    // The schedule leaves out member numbers.
    return {
      status: 200,
      body: {
        date: date.toString(),
        reservations: onDate.map((r) => toJson(r, { withMember: false })),
      },
    };
  }

  function createReservation(body: unknown, key: string): FakeResponse {
    if (!isRecord(body))
      return fail(400, "invalid_request", "body must be a JSON object");
    const { courtNumber, activity: code, length, memberNumber } = body;
    const start = parseInstantWithOffset(body.start);
    if (
      !Number.isInteger(courtNumber) ||
      typeof code !== "string" ||
      !Number.isInteger(length) ||
      !Number.isInteger(memberNumber) ||
      !start
    ) {
      return fail(
        400,
        "invalid_request",
        "courtNumber, activity, start (with an offset), length and memberNumber are required",
      );
    }
    if (!FACILITY.courts.some((c) => c.courtNumber === courtNumber)) {
      return fail(400, "unknown_court", `no court ${courtNumber}`);
    }
    const activity = ACTIVITIES.find((a) => a.code === code);
    if (!activity) return fail(400, "unknown_activity", `no activity ${code}`);
    if (!members.some((m) => m.memberNumber === memberNumber)) {
      return fail(400, "unknown_member", `no member ${memberNumber}`);
    }
    const zoned = start.toZonedDateTimeISO(TIME_ZONE);
    if (
      zoned.minute % 15 !== 0 ||
      zoned.second !== 0 ||
      zoned.millisecond !== 0
    ) {
      return fail(
        400,
        "invalid_start",
        "start must fall on a 15 minute boundary",
      );
    }
    if (length !== activity.length) {
      return fail(
        422,
        "length_mismatch",
        `${activity.code} reservations are ${activity.length} minutes`,
      );
    }
    const date = zoned.toPlainDate();
    if (!dateInRange(date, today())) {
      return fail(
        400,
        "date_out_of_range",
        "date must be within 7 days back and 90 days ahead",
      );
    }
    const hours = FACILITY.hours[DAY_NAMES[zoned.dayOfWeek - 1]];
    const end = start.add({ minutes: activity.length });
    const fits =
      hours !== undefined &&
      Temporal.Instant.compare(start, at(date, hours.open)) >= 0 &&
      Temporal.Instant.compare(end, at(date, hours.close)) <= 0;
    if (!fits) {
      return fail(
        400,
        "outside_hours",
        "reservation must fit inside opening hours",
      );
    }
    // No conflict check: the real Riverside books over anything.
    const reservation: Reservation = {
      reservationId: nextReservationId++,
      courtNumber: courtNumber as number,
      activity: activity.code,
      start,
      length: activity.length,
      status: "booked",
      memberNumber: memberNumber as number,
      key,
    };
    reservations.push(reservation);
    return { status: 201, body: toJson(reservation) };
  }

  function at(date: Temporal.PlainDate, time: string): Temporal.Instant {
    return date
      .toZonedDateTime({
        timeZone: TIME_ZONE,
        plainTime: Temporal.PlainTime.from(time),
      })
      .toInstant();
  }

  /** Member numbers come back only from create and cancel. */
  function toJson(reservation: Reservation, { withMember = true } = {}) {
    return {
      reservationId: reservation.reservationId,
      courtNumber: reservation.courtNumber,
      activity: reservation.activity,
      start: local(reservation.start),
      length: reservation.length,
      status: reservation.status,
      ...(withMember ? { memberNumber: reservation.memberNumber } : {}),
    };
  }

  return {
    reset,

    handle(request: FakeRequest): FakeResponse {
      if (request.headers["x-api-key"] !== apiKey) {
        return fail(401, "unauthorized", "missing or unknown key");
      }
      if (request.bodyInvalid)
        return fail(400, "invalid_request", "body must be JSON");
      const { method, path, query, body } = request;
      const route = `${method} ${path}`;

      if (route === "GET /v1/facility") return { status: 200, body: FACILITY };
      if (route === "GET /v1/activities") {
        return { status: 200, body: { activities: ACTIVITIES } };
      }
      if (route === "GET /v1/members") return listMembers(query);
      if (route === "POST /v1/members") return createMember(body);
      if (route === "GET /v1/schedule") return getSchedule(query);
      if (route === "POST /v1/reservations")
        return createReservation(body, apiKey);

      const memberMatch = /^\/v1\/members\/(\d+)$/.exec(path);
      if (memberMatch && method === "GET") {
        const member = members.find(
          (m) => m.memberNumber === Number(memberMatch[1]),
        );
        return member
          ? { status: 200, body: member }
          : fail(404, "not_found", "no member with that number");
      }

      const cancelMatch = /^\/v1\/reservations\/(\d+)\/cancel$/.exec(path);
      if (cancelMatch && method === "POST") {
        const reservation = reservations.find(
          (r) => r.reservationId === Number(cancelMatch[1]),
        );
        if (!reservation)
          return fail(404, "not_found", "no reservation with that id");
        if (reservation.key !== apiKey) {
          return fail(
            403,
            "forbidden",
            "the reservation belongs to another member",
          );
        }
        reservation.status = "cancelled";
        return { status: 200, body: toJson(reservation) };
      }

      return fail(404, "not_found", `no route ${route}`);
    },

    addFrontDeskBooking(body: unknown): FakeResponse {
      return createReservation(body, FRONT_DESK);
    },
  };
}

function fail(status: number, reason: string, detail: string): FakeResponse {
  return { status, body: { status: "error", reason, detail } };
}
