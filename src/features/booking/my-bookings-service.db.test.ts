// Runs against the Supabase local stack (npm run db:start), never the
// hosted database. The club is an in-memory stand-in for an adapter.
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { Temporal } from "temporal-polyfill";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import type { CancelResult, ClubAdapter, ClubBooking } from "@/clubs/adapter";
import { ClubError } from "@/clubs/errors";
import * as schema from "@/db/schema";
import { bookings, clubs, people } from "@/db/schema";
import type { E164 } from "@/features/identity/phone";

import { findGuardrail } from "./ledger-service";
import {
  cancelMyBooking,
  syncMyBookings,
  type MyBookingsDeps,
} from "./my-bookings-service";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const sql = postgres(LOCAL_DB, { prepare: false, max: 5, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

const TZ = "America/Denver";
const CLUB = "test-mine-club";
// Fake 555 numbers only used by this file.
const PHONE: E164 = "+17205550180";
const OTHER_PHONE: E164 = "+17205550181";

const NOW = Temporal.Instant.from("2026-12-16T18:00:00Z");

function at(date: string, clock: string): Temporal.Instant {
  return Temporal.PlainDate.from(date)
    .toZonedDateTime({
      timeZone: TZ,
      plainTime: Temporal.PlainTime.from(clock),
    })
    .toInstant();
}

/** A club that lists `listed` and cancels by id; calls are counted. */
class MemoryClub implements Partial<ClubAdapter> {
  readonly clubId = CLUB;
  listed: ClubBooking[] = [];
  listCalls: string[] = [];
  cancelCalls: string[] = [];
  down = false;
  cancelResult: CancelResult = { kind: "cancelled" };

  async getBookings(date: Temporal.PlainDate): Promise<ClubBooking[]> {
    this.listCalls.push(date.toString());
    if (this.down) throw new ClubError(CLUB, "unavailable", "down");
    return this.listed;
  }

  async cancel(externalId: string): Promise<CancelResult> {
    this.cancelCalls.push(externalId);
    if (this.down) throw new ClubError(CLUB, "unknown_outcome", "timeout");
    return this.cancelResult;
  }
}

let club: MemoryClub;

function deps(): MyBookingsDeps {
  return {
    db,
    adapters: [club as unknown as ClubAdapter],
    clubs: [{ id: CLUB, name: "Testside", timeZone: TZ }],
    now: () => NOW,
    log: () => {},
  };
}

async function person(phone: E164 = PHONE): Promise<string> {
  const [row] = await db
    .insert(people)
    .values({ firstName: "Pat", lastName: "Lee", phoneE164: phone })
    .returning({ id: people.id });
  return row!.id;
}

let courts = 0;

/** A booking row; each gets its own court so none overlap. */
async function booking(
  personId: string,
  options: {
    status: "pending" | "confirmed" | "failed" | "cancelled";
    start?: Temporal.Instant;
    externalId?: string | null;
  },
): Promise<{
  id: string;
  courtId: string;
  start: Temporal.Instant;
  end: Temporal.Instant;
}> {
  const start = options.start ?? at("2026-12-17", "09:00");
  const end = start.add({ hours: 1 });
  const courtId = `C${++courts}`;
  const [row] = await db
    .insert(bookings)
    .values({
      personId,
      clubId: CLUB,
      courtId,
      courtName: `Court ${courts}`,
      sport: "tennis",
      activity: "TN",
      startsAt: new Date(start.epochMilliseconds),
      endsAt: new Date(end.epochMilliseconds),
      status: options.status,
      externalId:
        options.externalId === undefined ? `ext-${courts}` : options.externalId,
    })
    .returning({ id: bookings.id });
  return { id: row!.id, courtId, start, end };
}

async function statusOf(id: string) {
  const [row] = await db
    .select({ status: bookings.status })
    .from(bookings)
    .where(eq(bookings.id, id));
  return row!.status;
}

function listing(
  externalId: string,
  b: { courtId: string; start: Temporal.Instant; end: Temporal.Instant },
  status: ClubBooking["status"] = "active",
): ClubBooking {
  const { courtId, start, end } = b;
  return { externalId, courtId, activity: "TN", start, end, status };
}

async function cleanUp() {
  await db.delete(bookings).where(eq(bookings.clubId, CLUB));
  await db
    .delete(people)
    .where(inArray(people.phoneE164, [PHONE, OTHER_PHONE]));
}

beforeAll(async () => {
  await db
    .insert(clubs)
    .values({
      id: CLUB,
      name: "Testside",
      adapter: "memory",
      baseUrl: "http://127.0.0.1:1",
      apiKeyEncrypted: "unused",
      timezone: TZ,
    })
    .onConflictDoNothing();
});

beforeEach(async () => {
  await cleanUp();
  club = new MemoryClub();
});

afterEach(cleanUp);

afterAll(async () => {
  await db.delete(clubs).where(eq(clubs.id, CLUB));
  await sql.end();
});

describe("syncing my bookings", () => {
  it("lists bookings oldest first", async () => {
    const personId = await person();
    const later = await booking(personId, {
      status: "confirmed",
      start: at("2026-12-18", "09:00"),
    });
    const sooner = await booking(personId, { status: "confirmed" });

    const { bookings: listed } = await syncMyBookings(deps(), personId);

    expect(listed.map((b) => b.id)).toEqual([sooner.id, later.id]);
  });

  it("leaves out failed attempts", async () => {
    const personId = await person();
    await booking(personId, { status: "failed" });

    const { bookings: listed } = await syncMyBookings(deps(), personId);

    expect(listed).toEqual([]);
  });

  it("leaves out other people's bookings", async () => {
    const personId = await person();
    await booking(await person(OTHER_PHONE), { status: "confirmed" });

    const { bookings: listed } = await syncMyBookings(deps(), personId);

    expect(listed).toEqual([]);
  });

  it("marks a booking cancelled when the club lists it cancelled", async () => {
    const personId = await person();
    const b = await booking(personId, {
      status: "confirmed",
      externalId: "x1",
    });
    club.listed = [listing("x1", b, "cancelled")];

    const { bookings: listed } = await syncMyBookings(deps(), personId);

    expect(listed[0]!.status).toBe("cancelled");
  });

  it("keeps a booking booked when the club doesn't list it", async () => {
    const personId = await person();
    await booking(personId, { status: "confirmed" });

    const { bookings: listed } = await syncMyBookings(deps(), personId);

    expect(listed[0]!.status).toBe("confirmed");
  });

  it("confirms a pending booking the club has", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "pending", externalId: null });
    club.listed = [listing("x9", b)];

    const { bookings: listed } = await syncMyBookings(deps(), personId);

    expect(listed[0]).toMatchObject({ status: "confirmed", externalId: "x9" });
  });

  it("drops a pending booking the club doesn't have", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "pending", externalId: null });

    await syncMyBookings(deps(), personId);

    expect(await statusOf(b.id)).toBe("failed");
  });

  it("asks the club once for two bookings on the same day", async () => {
    const personId = await person();
    await booking(personId, { status: "confirmed" });
    await booking(personId, {
      status: "confirmed",
      start: at("2026-12-17", "11:00"),
    });

    await syncMyBookings(deps(), personId);

    expect(club.listCalls).toEqual(["2026-12-17"]);
  });

  it("doesn't ask the club about bookings that are over", async () => {
    const personId = await person();
    await booking(personId, {
      status: "confirmed",
      start: at("2026-12-15", "09:00"),
    });

    await syncMyBookings(deps(), personId);

    expect(club.listCalls).toEqual([]);
  });

  it("names a club that doesn't answer", async () => {
    const personId = await person();
    await booking(personId, { status: "confirmed" });
    club.down = true;

    const { unanswered } = await syncMyBookings(deps(), personId);

    expect(unanswered).toEqual(["Testside"]);
  });

  it("keeps a pending booking pending when the club doesn't answer", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "pending", externalId: null });
    club.down = true;

    await syncMyBookings(deps(), personId);

    expect(await statusOf(b.id)).toBe("pending");
  });
});

describe("cancelling a booking", () => {
  it("cancels it at the club by its booking id", async () => {
    const personId = await person();
    const b = await booking(personId, {
      status: "confirmed",
      externalId: "x1",
    });

    await cancelMyBooking(deps(), personId, b.id);

    expect(club.cancelCalls).toEqual(["x1"]);
  });

  it("marks it cancelled once the club confirms", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "confirmed" });

    const outcome = await cancelMyBooking(deps(), personId, b.id);

    expect([outcome, await statusOf(b.id)]).toEqual([
      { kind: "cancelled" },
      "cancelled",
    ]);
  });

  it("keeps it booked when the club doesn't answer", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "confirmed" });
    club.down = true;

    const outcome = await cancelMyBooking(deps(), personId, b.id);

    expect([outcome, await statusOf(b.id)]).toEqual([
      { kind: "unanswered", clubName: "Testside" },
      "confirmed",
    ]);
  });

  it("keeps it booked when the club doesn't know the booking", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "confirmed" });
    club.cancelResult = { kind: "not_found" };

    const outcome = await cancelMyBooking(deps(), personId, b.id);

    expect([outcome, await statusOf(b.id)]).toEqual([
      { kind: "refused", clubName: "Testside" },
      "confirmed",
    ]);
  });

  it("refuses once the booking has started", async () => {
    const personId = await person();
    const b = await booking(personId, {
      status: "confirmed",
      start: NOW.subtract({ minutes: 5 }),
    });

    const outcome = await cancelMyBooking(deps(), personId, b.id);

    expect([outcome, club.cancelCalls]).toEqual([{ kind: "started" }, []]);
  });

  it("refuses a booking that starts this very moment", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "confirmed", start: NOW });

    const outcome = await cancelMyBooking(deps(), personId, b.id);

    expect(outcome).toEqual({ kind: "started" });
  });

  it("won't cancel another person's booking", async () => {
    const personId = await person();
    const theirs = await booking(await person(OTHER_PHONE), {
      status: "confirmed",
    });

    const outcome = await cancelMyBooking(deps(), personId, theirs.id);

    expect([outcome, club.cancelCalls]).toEqual([{ kind: "not_found" }, []]);
  });

  it("won't cancel a booking the club hasn't confirmed", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "pending", externalId: null });

    const outcome = await cancelMyBooking(deps(), personId, b.id);

    expect(outcome).toEqual({ kind: "not_cancellable" });
  });

  it("says cancelled without asking the club again when already cancelled", async () => {
    const personId = await person();
    const b = await booking(personId, { status: "cancelled" });

    const outcome = await cancelMyBooking(deps(), personId, b.id);

    expect([outcome, club.cancelCalls]).toEqual([{ kind: "cancelled" }, []]);
  });
});

describe("guardrails before booking", () => {
  const NINE = at("2026-12-17", "09:00");
  const TEN = NINE.add({ hours: 1 });

  it("allows a free time", async () => {
    const personId = await person();

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });

  it("says same when they already have this exact time", async () => {
    const personId = await person();
    await booking(personId, { status: "confirmed", start: NINE });

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toEqual({
      kind: "same",
    });
  });

  it("says same when that time is still pending", async () => {
    const personId = await person();
    await booking(personId, { status: "pending", start: NINE });

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toEqual({
      kind: "same",
    });
  });

  it("says overlap when another booking overlaps by half an hour", async () => {
    const personId = await person();
    await booking(personId, {
      status: "confirmed",
      start: NINE.add({ minutes: 30 }),
    });

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toEqual({
      kind: "overlap",
    });
  });

  it("allows a time that starts as another booking ends", async () => {
    const personId = await person();
    await booking(personId, { status: "confirmed", start: TEN });

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });

  it("ignores a cancelled booking at the same time", async () => {
    const personId = await person();
    await booking(personId, { status: "cancelled", start: NINE });

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });

  it("says limit at three upcoming bookings", async () => {
    const personId = await person();
    for (const day of ["2026-12-18", "2026-12-19", "2026-12-20"]) {
      await booking(personId, { status: "confirmed", start: at(day, "09:00") });
    }

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toEqual({
      kind: "limit",
      max: 3,
    });
  });

  it("says limit when other people on the same phone have three upcoming", async () => {
    const personId = await person();
    for (const day of ["2026-12-18", "2026-12-19", "2026-12-20"]) {
      await booking(await person(), {
        status: "confirmed",
        start: at(day, "09:00"),
      });
    }

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toEqual({
      kind: "limit",
      max: 3,
    });
  });

  it("doesn't count another phone's bookings toward the limit", async () => {
    const personId = await person();
    for (const day of ["2026-12-18", "2026-12-19", "2026-12-20"]) {
      await booking(await person(OTHER_PHONE), {
        status: "confirmed",
        start: at(day, "09:00"),
      });
    }

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });

  it("allows a time another person on the same phone has booked", async () => {
    const personId = await person();
    await booking(await person(), { status: "confirmed", start: NINE });

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });

  it("allows a booking with two upcoming", async () => {
    const personId = await person();
    for (const day of ["2026-12-18", "2026-12-19"]) {
      await booking(personId, { status: "confirmed", start: at(day, "09:00") });
    }

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });

  it("doesn't count bookings that are over toward the limit", async () => {
    const personId = await person();
    await booking(personId, {
      status: "confirmed",
      start: at("2026-12-15", "09:00"),
    });
    for (const day of ["2026-12-18", "2026-12-19"]) {
      await booking(personId, { status: "confirmed", start: at(day, "09:00") });
    }

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });

  it("ignores other people's bookings", async () => {
    const personId = await person();
    await booking(await person(OTHER_PHONE), {
      status: "confirmed",
      start: NINE,
    });

    expect(await findGuardrail(db, personId, NINE, TEN, NOW)).toBeNull();
  });
});
