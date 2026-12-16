// Fake Northside Racquet Club, from northsideracquetclub.yaml and what the
// real API did (read-only calls and test bookings, 2026-12-15).
//
// Real behavior copied: Bearer auth; UTC times; slots on a grid from 08:00
// club time, one reservation length apart, ending by 21:00; availability
// hides slots already started; a booking must start on a slot (400
// invalid_slot_start) and a taken court is a 409 slot_unavailable; a
// duplicate member is a 409 member_exists with its id; /bookings and
// cancel see only your key's bookings; cancel is idempotent (204); dates
// outside 7 days back to 90 ahead are a 400 date_out_of_range; an unknown
// type is a 400 unknown_type.
//
// Guessed (the spec names no code): unauthorized, not_found,
// invalid_request, unknown_member, unknown_court, invalid_phone,
// missing_filter.
import { readFileSync } from "node:fs";

import { Temporal } from "temporal-polyfill";

import {
  dateInRange,
  isRecord,
  overlaps,
  parseDate,
  parseInstantWithOffset,
  usDigits,
  type Clock,
  type FakeClub,
  type FakeRequest,
  type FakeResponse,
} from "./core.ts";

const TIME_ZONE = "America/Denver";
const FIRST_START = Temporal.PlainTime.from("08:00");
const CLOSE = Temporal.PlainTime.from("21:00");

interface Court {
  id: string;
  name: string;
  sport: string;
}

interface ReservationType {
  id: string;
  name: string;
  durationMinutes: number;
  sport: string;
}

interface Member {
  id: string;
  firstName: string;
  lastName: string;
  /** E.164 */
  phone: string;
  email: string | null;
  birthDate: string | null;
}

interface Booking {
  id: string;
  courtId: string;
  typeId: string;
  start: Temporal.Instant;
  end: Temporal.Instant;
  memberId: string;
  memberName: string;
  status: "confirmed" | "cancelled";
  /** Who made it: bookings are visible only to their key. */
  key: string;
}

/** The key the front desk "uses": never one a client sends. */
const FRONT_DESK = "\0front-desk";

function fixture<T>(name: string): T {
  const url = new URL(
    `../src/clubs/northside/__fixtures__/${name}`,
    import.meta.url,
  );
  return JSON.parse(readFileSync(url, "utf8")) as T;
}

/** Recorded from the real club. */
const COURTS = fixture<{ courts: Court[] }>("courts.json").courts;
const TYPES = fixture<{ reservationTypes: ReservationType[] }>(
  "reservation-types.json",
).reservationTypes;

/**
 * Maria Lopez as the real search returned her, plus the people we looked
 * up by hand (ids and birth dates from the real club, 2026-12-15).
 */
const SEED_MEMBERS: Member[] = [
  ...fixture<{ members: Member[] }>("members-search-by-phone.json").members,
  {
    id: "mb_7d1w5k",
    firstName: "Dana",
    lastName: "Whitfield",
    phone: "+17205550117",
    email: null,
    birthDate: "1979-04-12",
  },
  {
    id: "mb_7d1w6e",
    firstName: "Eli",
    lastName: "Whitfield",
    phone: "+17205550117",
    email: null,
    birthDate: "2011-09-03",
  },
  {
    id: "mb_3k0b7n",
    firstName: "Kevin",
    lastName: "O'Brien",
    phone: "+13035550163",
    email: null,
    birthDate: "1995-08-17",
  },
];

export function createFakeNorthside(options: {
  apiKey: string;
  clock: Clock;
}): FakeClub {
  const { apiKey, clock } = options;
  let members: Member[] = [];
  let bookings: Booking[] = [];
  let nextId = 0;

  function reset(): void {
    members = SEED_MEMBERS.map((member) => ({ ...member }));
    bookings = [];
    nextId = 0;
  }
  reset();

  /** Readable, unique, and in the real format (bk_ + 12 hex digits). */
  function newBookingId(): string {
    nextId++;
    return `bk_${nextId.toString(16).padStart(12, "0")}`;
  }

  function newMemberId(): string {
    nextId++;
    return `mb_f${nextId.toString(36).padStart(5, "0")}`;
  }

  function today(): Temporal.PlainDate {
    return clock.now().toZonedDateTimeISO(TIME_ZONE).toPlainDate();
  }

  /** Every slot start on the grid for one type, court-independent. */
  function gridStarts(
    date: Temporal.PlainDate,
    type: ReservationType,
  ): Temporal.Instant[] {
    const starts: Temporal.Instant[] = [];
    const close = date.toZonedDateTime({
      timeZone: TIME_ZONE,
      plainTime: CLOSE,
    });
    let start = date.toZonedDateTime({
      timeZone: TIME_ZONE,
      plainTime: FIRST_START,
    });
    for (;;) {
      const end = start.add({ minutes: type.durationMinutes });
      if (Temporal.ZonedDateTime.compare(end, close) > 0) break;
      starts.push(start.toInstant());
      start = end;
    }
    return starts;
  }

  function courtTaken(
    courtId: string,
    range: { start: Temporal.Instant; end: Temporal.Instant },
  ): boolean {
    return bookings.some(
      (booking) =>
        booking.courtId === courtId &&
        booking.status === "confirmed" &&
        overlaps(booking, range),
    );
  }

  function getAvailability(query: URLSearchParams): FakeResponse {
    const date = parseDate(query.get("date"));
    const typeId = query.get("typeId");
    if (!date || !typeId) {
      return fail(400, "invalid_request", "date and typeId are required");
    }
    if (!dateInRange(date, today())) {
      return fail(
        400,
        "date_out_of_range",
        "date must be within 7 days back and 90 days ahead",
      );
    }
    const type = TYPES.find((t) => t.id === typeId);
    if (!type) return fail(400, "unknown_type", `unknown typeId ${typeId}`);

    const now = clock.now();
    const slots = COURTS.filter((court) => court.sport === type.sport).flatMap(
      (court) =>
        gridStarts(date, type).flatMap((start) => {
          const end = start.add({ minutes: type.durationMinutes });
          if (Temporal.Instant.compare(start, now) <= 0) return [];
          if (courtTaken(court.id, { start, end })) return [];
          return [{ courtId: court.id, start: utc(start), end: utc(end) }];
        }),
    );
    return { status: 200, body: { date: date.toString(), typeId, slots } };
  }

  function createBooking(body: unknown, key: string): FakeResponse {
    if (!isRecord(body))
      return fail(400, "invalid_request", "body must be a JSON object");
    const { courtId, typeId, memberId } = body;
    const start = parseInstantWithOffset(body.start);
    if (
      typeof courtId !== "string" ||
      typeof typeId !== "string" ||
      typeof memberId !== "string" ||
      !start
    ) {
      return fail(
        400,
        "invalid_request",
        "courtId, typeId, start (with a timezone) and memberId are required",
      );
    }
    const type = TYPES.find((t) => t.id === typeId);
    if (!type) return fail(400, "unknown_type", `unknown typeId ${typeId}`);
    const court = COURTS.find((c) => c.id === courtId);
    if (!court || court.sport !== type.sport) {
      return fail(
        400,
        "unknown_court",
        `court ${courtId} can't be booked for ${typeId}`,
      );
    }
    const member = members.find((m) => m.id === memberId);
    if (!member) return fail(400, "unknown_member", `no member ${memberId}`);

    const date = start.toZonedDateTimeISO(TIME_ZONE).toPlainDate();
    if (!dateInRange(date, today())) {
      return fail(
        400,
        "date_out_of_range",
        "date must be within 7 days back and 90 days ahead",
      );
    }
    const onGrid = gridStarts(date, type).some((s) => s.equals(start));
    if (!onGrid || Temporal.Instant.compare(start, clock.now()) <= 0) {
      return fail(
        400,
        "invalid_slot_start",
        "start must match a slot returned by GET /availability",
      );
    }
    const end = start.add({ minutes: type.durationMinutes });
    // Check and insert with no await in between: Node runs one request at
    // a time, so two racing requests can't both pass this check.
    if (courtTaken(court.id, { start, end })) {
      return fail(
        409,
        "slot_unavailable",
        "that court is already booked at that time",
      );
    }
    const booking: Booking = {
      id: newBookingId(),
      courtId: court.id,
      typeId: type.id,
      start,
      end,
      memberId: member.id,
      memberName: `${member.firstName} ${member.lastName}`,
      status: "confirmed",
      key,
    };
    bookings.push(booking);
    return { status: 201, body: toJson(booking) };
  }

  function searchMembers(query: URLSearchParams): FakeResponse {
    const phone = query.get("phone");
    const lastName = query.get("lastName");
    const firstName = query.get("firstName");
    const birthDate = query.get("birthDate");
    if (!phone && !lastName) {
      return fail(400, "missing_filter", "send at least phone or lastName");
    }
    const digits = phone ? usDigits(phone) : null;
    const found = members.filter(
      (m) =>
        (!phone || (digits !== null && usDigits(m.phone) === digits)) &&
        (!lastName || sameName(m.lastName, lastName)) &&
        (!firstName || sameName(m.firstName, firstName)) &&
        (!birthDate || m.birthDate === birthDate),
    );
    return { status: 200, body: { members: found.slice(0, 20) } };
  }

  function createMember(body: unknown): FakeResponse {
    if (!isRecord(body))
      return fail(400, "invalid_request", "body must be a JSON object");
    const { firstName, lastName, phone, email, birthDate } = body;
    if (
      typeof firstName !== "string" ||
      typeof lastName !== "string" ||
      typeof phone !== "string" ||
      firstName.trim() === "" ||
      lastName.trim() === ""
    ) {
      return fail(
        400,
        "invalid_request",
        "firstName, lastName and phone are required",
      );
    }
    const digits = usDigits(phone);
    if (!digits)
      return fail(400, "invalid_phone", "phone must be a 10 digit US number");
    if (
      birthDate !== undefined &&
      (typeof birthDate !== "string" || !parseDate(birthDate))
    ) {
      return fail(400, "invalid_request", "birthDate must be YYYY-MM-DD");
    }
    const existing = members.find(
      (m) =>
        sameName(m.firstName, firstName) &&
        sameName(m.lastName, lastName) &&
        usDigits(m.phone) === digits,
    );
    if (existing) {
      return {
        status: 409,
        body: {
          error: {
            code: "member_exists",
            message: "a member with that name and phone already exists",
            memberId: existing.id,
          },
        },
      };
    }
    const member: Member = {
      id: newMemberId(),
      firstName,
      lastName,
      phone: `+1${digits}`,
      email: typeof email === "string" ? email : null,
      birthDate: typeof birthDate === "string" ? birthDate : null,
    };
    members.push(member);
    return { status: 201, body: member };
  }

  function listBookings(query: URLSearchParams, key: string): FakeResponse {
    const date = parseDate(query.get("date"));
    if (!date) return fail(400, "invalid_request", "date is required");
    if (!dateInRange(date, today())) {
      return fail(
        400,
        "date_out_of_range",
        "date must be within 7 days back and 90 days ahead",
      );
    }
    const mine = bookings.filter(
      (b) =>
        b.key === key &&
        b.start.toZonedDateTimeISO(TIME_ZONE).toPlainDate().equals(date),
    );
    return { status: 200, body: { bookings: mine.map(toJson) } };
  }

  return {
    reset,

    handle(request: FakeRequest): FakeResponse {
      const auth = request.headers.authorization;
      if (auth !== `Bearer ${apiKey}`) {
        return fail(401, "unauthorized", "missing or unknown key");
      }
      if (request.bodyInvalid) {
        return fail(400, "invalid_request", "body must be JSON");
      }
      const { method, path, query, body } = request;
      const route = `${method} ${path}`;

      if (route === "GET /courts")
        return { status: 200, body: { courts: COURTS } };
      if (route === "GET /reservation-types") {
        return { status: 200, body: { reservationTypes: TYPES } };
      }
      if (route === "GET /availability") return getAvailability(query);
      if (route === "GET /members") return searchMembers(query);
      if (route === "POST /members") return createMember(body);
      if (route === "GET /bookings") return listBookings(query, apiKey);
      if (route === "POST /bookings") return createBooking(body, apiKey);

      const memberMatch = /^\/members\/([^/]+)$/.exec(path);
      if (memberMatch && method === "GET") {
        const member = members.find(
          (m) => m.id === decodeURIComponent(memberMatch[1]),
        );
        return member
          ? { status: 200, body: member }
          : fail(404, "not_found", "no such member");
      }

      const bookingMatch = /^\/bookings\/([^/]+)$/.exec(path);
      if (bookingMatch && (method === "GET" || method === "DELETE")) {
        const id = decodeURIComponent(bookingMatch[1]);
        const booking = bookings.find((b) => b.id === id && b.key === apiKey);
        if (!booking) return fail(404, "not_found", "no such booking");
        if (method === "GET") return { status: 200, body: toJson(booking) };
        booking.status = "cancelled";
        return { status: 204 };
      }

      return fail(404, "not_found", `no route ${route}`);
    },

    addFrontDeskBooking(body: unknown): FakeResponse {
      return createBooking(body, FRONT_DESK);
    },
  };
}

function fail(status: number, code: string, message: string): FakeResponse {
  return { status, body: { error: { code, message } } };
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function utc(instant: Temporal.Instant): string {
  return instant.toString({ smallestUnit: "second" });
}

function toJson(booking: Booking) {
  return {
    id: booking.id,
    courtId: booking.courtId,
    typeId: booking.typeId,
    start: utc(booking.start),
    end: utc(booking.end),
    memberId: booking.memberId,
    memberName: booking.memberName,
    status: booking.status,
  };
}
