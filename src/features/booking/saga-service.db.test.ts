// Runs against the Supabase local stack (npm run db:start), never the
// hosted database. The clubs are in-memory stand-ins for the adapters, so
// these tests are about the saga and the database, not the HTTP.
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

import type {
  BookRequest,
  BookResult,
  ClubAdapter,
  ClubBooking,
  ClubMember,
  NewMember,
  OpenSlot,
} from "@/clubs/adapter";
import { ClubError } from "@/clubs/errors";
import * as schema from "@/db/schema";
import { bookings, clubMembers, clubs, people } from "@/db/schema";
import type { CircuitBreaker } from "@/features/availability/gather-slots";
import type { E164 } from "@/features/identity/phone";

import {
  checkBooking,
  runBookingSaga,
  type BookingOutcome,
  type SagaDeps,
} from "./saga-service";
import { HOLD_SECONDS } from "./ledger-service";
import { linkMemberNumber } from "./member-service";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const sql = postgres(LOCAL_DB, { prepare: false, max: 10, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

const TZ = "America/Denver";
const NORTH = "test-saga-north";
const RIVER = "test-saga-river";
// Fake 555 numbers only used by this file.
const PHONE: E164 = "+17205550170";
const OTHER_PHONE: E164 = "+17205550171";

const NOW = Temporal.Instant.from("2026-12-16T18:00:00Z");
const DAY = Temporal.PlainDate.from("2026-12-17");

function local(clock: string): Temporal.Instant {
  return DAY.toZonedDateTime({
    timeZone: TZ,
    plainTime: Temporal.PlainTime.from(clock),
  }).toInstant();
}

/** Hour-long slots on the hour, 8 AM to 2 PM. */
const HOURS = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00"];
const NINE = { start: local("09:00"), end: local("10:00") };

interface Court {
  id: string;
  name: string;
  shared?: boolean;
}

/**
 * A club in memory. Bookings overlap-check like Northside; `nextBook`
 * overrides the next book() call (a refusal, a timeout, a race).
 */
class MemoryClub implements ClubAdapter {
  members: ClubMember[] = [];
  booked: ClubBooking[] = [];
  nextBook: ((request: BookRequest) => Promise<BookResult>) | null = null;
  down = false;
  createdMembers = 0;
  cancelled: string[] = [];
  private ids = 0;

  constructor(
    readonly clubId: string,
    private readonly courts: Court[],
  ) {}

  async getOpenSlots(): Promise<OpenSlot[]> {
    if (this.down) throw new ClubError(this.clubId, "unavailable", "down");
    return this.courts.flatMap((court) =>
      HOURS.flatMap((clock) => {
        const start = local(clock);
        const end = start.add({ hours: 1 });
        const taken = this.booked.some(
          (b) =>
            b.status === "active" &&
            b.courtId === court.id &&
            Temporal.Instant.compare(b.start, end) < 0 &&
            Temporal.Instant.compare(start, b.end) < 0,
        );
        return taken
          ? []
          : [
              {
                courtId: court.id,
                courtName: court.name,
                sharedCourt: court.shared ?? false,
                sport: "tennis" as const,
                activity: "TN",
                start,
                end,
              },
            ];
      }),
    );
  }

  async findMembersByPhone(phone: E164): Promise<ClubMember[]> {
    return this.members.filter((m) => m.phoneE164 === phone);
  }

  async getMember(externalId: string): Promise<ClubMember | null> {
    return this.members.find((m) => m.externalId === externalId) ?? null;
  }

  async createMember(input: NewMember) {
    this.createdMembers++;
    const member: ClubMember = {
      externalId: `${this.clubId}-m${++this.ids}`,
      firstName: input.firstName,
      lastName: input.lastName,
      phoneRaw: input.phone,
      phoneE164: input.phone,
      email: input.email ?? null,
      birthDate: input.birthDate ?? null,
    };
    this.members.push(member);
    return { kind: "created" as const, member };
  }

  async book(request: BookRequest): Promise<BookResult> {
    const override = this.nextBook;
    if (override) {
      this.nextBook = null;
      return override(request);
    }
    return this.bookNow(request);
  }

  /** What the club does without overrides; yields first so races happen. */
  async bookNow(request: BookRequest): Promise<BookResult> {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const clash = this.booked.some(
      (b) =>
        b.status === "active" &&
        b.courtId === request.courtId &&
        Temporal.Instant.compare(b.start, request.end) < 0 &&
        Temporal.Instant.compare(request.start, b.end) < 0,
    );
    if (clash) return { kind: "slot_taken" };
    const booking: ClubBooking = {
      externalId: `${this.clubId}-b${++this.ids}`,
      courtId: request.courtId,
      activity: request.activity,
      start: request.start,
      end: request.end,
      status: "active",
    };
    this.booked.push(booking);
    return { kind: "booked", booking };
  }

  async getBookings(): Promise<ClubBooking[]> {
    return this.booked;
  }

  async cancel(externalId: string) {
    this.cancelled.push(externalId);
    const booking = this.booked.find((b) => b.externalId === externalId);
    if (booking) booking.status = "cancelled";
    return { kind: "cancelled" as const };
  }
}

const noBreaker: CircuitBreaker = {
  openClubIds: async () => new Set(),
  recordSuccess: async () => {},
  recordFailure: async () => {},
};

let north: MemoryClub;
let river: MemoryClub;

function deps(overrides: Partial<SagaDeps> = {}): SagaDeps {
  return {
    db,
    adapters: [north, river],
    clubs: [
      { id: NORTH, name: "Northside", timeZone: TZ },
      { id: RIVER, name: "Riverside", timeZone: TZ },
    ],
    breaker: noBreaker,
    now: () => NOW,
    log: () => {},
    ...overrides,
  };
}

async function person(
  firstName = "Pat",
  lastName = "Lee",
  phone: E164 = PHONE,
): Promise<string> {
  const [row] = await db
    .insert(people)
    .values({ firstName, lastName, phoneE164: phone })
    .returning({ id: people.id });
  return row!.id;
}

function book(
  personId: string,
  time = NINE,
  extra: { memberId?: string; deps?: SagaDeps } = {},
): Promise<BookingOutcome> {
  return runBookingSaga(extra.deps ?? deps(), {
    personId,
    sport: "tennis",
    ...time,
    ...(extra.memberId ? { memberId: extra.memberId } : {}),
  });
}

function booked(outcome: BookingOutcome) {
  if (outcome.kind !== "booked") {
    throw new Error(`expected booked, got ${JSON.stringify(outcome)}`);
  }
  return outcome.booking;
}

function clubMember(overrides: Partial<ClubMember>): ClubMember {
  return {
    externalId: "x",
    firstName: "Pat",
    lastName: "Lee",
    phoneRaw: PHONE,
    phoneE164: PHONE,
    email: null,
    birthDate: null,
    ...overrides,
  };
}

async function activeRows(clubId: string) {
  return db
    .select()
    .from(bookings)
    .where(eq(bookings.clubId, clubId))
    .then((rows) =>
      rows.filter((r) =>
        ["holding", "pending", "confirmed"].includes(r.status),
      ),
    );
}

async function cleanUp() {
  await db.delete(bookings).where(inArray(bookings.clubId, [NORTH, RIVER]));
  await db
    .delete(clubMembers)
    .where(inArray(clubMembers.clubId, [NORTH, RIVER]));
  await db
    .delete(people)
    .where(inArray(people.phoneE164, [PHONE, OTHER_PHONE]));
}

beforeAll(async () => {
  await db
    .insert(clubs)
    .values(
      [NORTH, RIVER].map((id) => ({
        id,
        name: id === NORTH ? "Northside" : "Riverside",
        adapter: "memory",
        baseUrl: "http://127.0.0.1:1",
        apiKeyEncrypted: "unused",
        timezone: TZ,
      })),
    )
    .onConflictDoNothing();
});

beforeEach(async () => {
  await cleanUp();
  north = new MemoryClub(NORTH, [{ id: "N1", name: "North Court 1" }]);
  river = new MemoryClub(RIVER, [{ id: "R1", name: "River Court 1" }]);
});

afterEach(cleanUp);

afterAll(async () => {
  await db.delete(clubs).where(inArray(clubs.id, [NORTH, RIVER]));
  await sql.end();
});

describe("booking", () => {
  it("books the court and records it as confirmed", async () => {
    const outcome = await book(await person());

    expect(booked(outcome)).toMatchObject({
      status: "confirmed",
      clubName: "Northside",
      courtName: "North Court 1",
    });
  });

  it("books at the club under the member it created", async () => {
    await book(await person());

    expect(north.booked.map((b) => b.courtId)).toEqual(["N1"]);
  });

  it("says the membership is new when it created one", async () => {
    const outcome = await book(await person());

    expect(booked(outcome)).toMatchObject({
      memberNumber: `${NORTH}-m1`,
      membershipCreated: true,
    });
  });

  it("reuses a member with the same phone and name instead of creating one", async () => {
    north.members.push(clubMember({ externalId: "mb_pat" }));

    const outcome = await book(await person());

    expect(booked(outcome)).toMatchObject({
      memberNumber: "mb_pat",
      membershipCreated: false,
    });
  });

  it("creates no member when it reuses one", async () => {
    north.members.push(clubMember({ externalId: "mb_pat" }));

    await book(await person());

    expect(north.createdMembers).toBe(0);
  });

  it("books at the club where they are already a member", async () => {
    river.members.push(clubMember({ externalId: "20050" }));

    const outcome = await book(await person());

    expect(booked(outcome).clubId).toBe(RIVER);
  });

  it("books under a typed member number whose record has their phone", async () => {
    river.members.push(
      clubMember({ externalId: "20051", firstName: "Patricia" }),
    );

    const outcome = await book(await person(), NINE, { memberId: "20051" });

    expect(booked(outcome).memberNumber).toBe("20051");
  });

  it("ignores a typed member number with someone else's phone and name", async () => {
    river.members.push(
      clubMember({
        externalId: "20052",
        firstName: "Dana",
        lastName: "Whitfield",
        phoneE164: OTHER_PHONE,
      }),
    );

    const outcome = await book(await person(), NINE, { memberId: "20052" });

    expect(booked(outcome).memberNumber).not.toBe("20052");
  });

  it("ignores a typed member number with their name but someone else's phone", async () => {
    river.members.push(
      clubMember({ externalId: "20053", phoneE164: OTHER_PHONE }),
    );

    const outcome = await book(await person(), NINE, { memberId: "20053" });

    expect(booked(outcome).memberNumber).not.toBe("20053");
  });

  it("never links another phone's record to the person who typed its number", async () => {
    const attacker = await person();
    river.members.push(
      clubMember({ externalId: "20054", phoneE164: OTHER_PHONE }),
    );

    await book(attacker, NINE, { memberId: "20054" });

    const linked = await db
      .select({ externalId: clubMembers.externalId })
      .from(clubMembers)
      .where(eq(clubMembers.personId, attacker));
    expect(linked.map((r) => r.externalId)).not.toContain("20054");
  });

  it("won't book a second name on the phone under the first name's record", async () => {
    const first = await person("Pat", "Lee");
    river.members.push(clubMember({ externalId: "20055" }));
    north.down = true;
    booked(await book(first));
    const second = await person("Fake", "Two");

    const outcome = await book(
      second,
      { start: local("11:00"), end: local("12:00") },
      { memberId: "20055" },
    );

    expect(outcome).toEqual({ kind: "name_mismatch" });
  });

  it("refuses when the club has their phone under another name", async () => {
    north.members.push(
      clubMember({ firstName: "Dana", lastName: "Whitfield" }),
    );
    river.down = true;

    const outcome = await book(await person());

    expect(outcome).toEqual({ kind: "name_mismatch" });
  });

  it("books the other club when one has their phone under another name", async () => {
    north.members.push(
      clubMember({ firstName: "Dana", lastName: "Whitfield" }),
    );

    const outcome = await book(await person());

    expect(booked(outcome).clubId).toBe(RIVER);
  });

  it("links the member record to the person for next time", async () => {
    const personId = await person();
    north.members.push(clubMember({ externalId: "mb_pat" }));

    await book(personId);

    const [row] = await db
      .select({ personId: clubMembers.personId })
      .from(clubMembers)
      .where(eq(clubMembers.externalId, "mb_pat"));
    expect(row?.personId).toBe(personId);
  });
});

describe("member number given at sign-in", () => {
  async function linkedNumbers(personId: string): Promise<string[]> {
    const rows = await db
      .select({ externalId: clubMembers.externalId })
      .from(clubMembers)
      .where(eq(clubMembers.personId, personId));
    return rows.map((r) => r.externalId);
  }

  it("books under the number later without it being typed again", async () => {
    const personId = await person();
    river.members.push(
      clubMember({ externalId: "20061", firstName: "Patricia" }),
    );
    await linkMemberNumber(db, [north, river], personId, "20061", () => {});

    const outcome = await book(personId);

    expect(booked(outcome).memberNumber).toBe("20061");
  });

  it("links the record when it has their verified phone", async () => {
    const personId = await person();
    river.members.push(
      clubMember({ externalId: "20062", firstName: "Patricia" }),
    );

    await linkMemberNumber(db, [north, river], personId, "20062", () => {});

    expect(await linkedNumbers(personId)).toEqual(["20062"]);
  });

  it("leaves a record with someone else's phone unlinked", async () => {
    const personId = await person();
    river.members.push(
      clubMember({ externalId: "20063", phoneE164: OTHER_PHONE }),
    );

    await linkMemberNumber(db, [north, river], personId, "20063", () => {});

    expect(await linkedNumbers(personId)).toEqual([]);
  });

  it("leaves a record already linked to another person with them", async () => {
    const first = await person("Pat", "Lee");
    river.members.push(clubMember({ externalId: "20064" }));
    await linkMemberNumber(db, [north, river], first, "20064", () => {});
    const second = await person("Fake", "Two");

    await linkMemberNumber(db, [north, river], second, "20064", () => {});

    expect(await linkedNumbers(second)).toEqual([]);
  });

  it("creates no member at any club", async () => {
    await linkMemberNumber(
      db,
      [north, river],
      await person(),
      "99999",
      () => {},
    );

    expect(north.createdMembers + river.createdMembers).toBe(0);
  });

  it("still links at the other club when one club is down", async () => {
    const personId = await person();
    north.members.push(clubMember({ externalId: "mb_pat" }));
    river.getMember = async () => {
      throw new ClubError(RIVER, "unavailable", "down");
    };

    await linkMemberNumber(db, [north, river], personId, "mb_pat", () => {});

    expect(await linkedNumbers(personId)).toEqual(["mb_pat"]);
  });
});

describe("falling back", () => {
  it("tries the next court when the club says the first is taken", async () => {
    north.nextBook = async () => ({ kind: "slot_taken" });

    const outcome = await book(await person());

    expect(booked(outcome).clubId).toBe(RIVER);
  });

  it("releases the refused court's hold", async () => {
    north.nextBook = async () => ({ kind: "slot_taken" });

    await book(await person());

    expect(await activeRows(NORTH)).toEqual([]);
  });

  it("tries the next court when the club rejects the booking", async () => {
    north.nextBook = async () => ({
      kind: "rejected",
      reason: "outside_hours",
      message: "",
    });

    const outcome = await book(await person());

    expect(booked(outcome).clubId).toBe(RIVER);
  });

  it("tries the other club when one fails before writing anything", async () => {
    north.nextBook = async () => {
      throw new ClubError(NORTH, "unavailable", "schedule read failed");
    };

    const outcome = await book(await person());

    expect(booked(outcome).clubId).toBe(RIVER);
  });

  it("says taken, with the nearest times, when every court refuses", async () => {
    north.nextBook = async () => ({ kind: "slot_taken" });
    river.nextBook = async () => ({ kind: "slot_taken" });

    const outcome = await book(await person());

    expect(outcome).toEqual({
      kind: "taken",
      nearest: [
        { start: local("08:00"), end: local("09:00") },
        { start: local("10:00"), end: local("11:00") },
        { start: local("11:00"), end: local("12:00") },
        { start: local("12:00"), end: local("13:00") },
      ],
      unanswered: [],
    });
  });

  it("says taken when the time is no longer open anywhere", async () => {
    await north.bookNow({
      ...NINE,
      courtId: "N1",
      activity: "TN",
      memberExternalId: "x",
    });
    await river.bookNow({
      ...NINE,
      courtId: "R1",
      activity: "TN",
      memberExternalId: "x",
    });

    const outcome = await book(await person());

    expect(outcome.kind).toBe("taken");
  });

  it("names a club that didn't answer when the time isn't open elsewhere", async () => {
    await north.bookNow({
      ...NINE,
      courtId: "N1",
      activity: "TN",
      memberExternalId: "x",
    });
    river.down = true;

    const outcome = await book(await person());

    expect(outcome).toMatchObject({
      kind: "unanswered",
      unanswered: ["Riverside"],
    });
  });

  it("clears an expired hold left by a crashed request", async () => {
    const stuck = await person("Sam", "Stuck", OTHER_PHONE);
    await db.insert(bookings).values({
      personId: stuck,
      clubId: NORTH,
      courtId: "N1",
      courtName: "North Court 1",
      sport: "tennis",
      activity: "TN",
      startsAt: new Date(NINE.start.epochMilliseconds),
      endsAt: new Date(NINE.end.epochMilliseconds),
      status: "holding",
      holdExpiresAt: new Date(NOW.subtract({ seconds: 1 }).epochMilliseconds),
    });

    const outcome = await book(await person());

    expect(booked(outcome).clubId).toBe(NORTH);
  });

  it("skips a court someone else holds that hasn't expired", async () => {
    const other = await person("Sam", "Holder", OTHER_PHONE);
    await db.insert(bookings).values({
      personId: other,
      clubId: NORTH,
      courtId: "N1",
      courtName: "North Court 1",
      sport: "tennis",
      activity: "TN",
      startsAt: new Date(NINE.start.epochMilliseconds),
      endsAt: new Date(NINE.end.epochMilliseconds),
      status: "holding",
      holdExpiresAt: new Date(
        NOW.add({ seconds: HOLD_SECONDS }).epochMilliseconds,
      ),
    });

    const outcome = await book(await person());

    expect(booked(outcome).clubId).toBe(RIVER);
  });

  it("cancels the club booking when its hold was cleared mid-booking", async () => {
    north.nextBook = async (request) => {
      // Our hold expired and someone cleared it while the club was slow.
      await db
        .update(bookings)
        .set({ status: "failed", failureReason: "hold_expired" })
        .where(eq(bookings.clubId, NORTH));
      return north.bookNow(request);
    };

    await book(await person());

    expect(north.cancelled).toEqual(north.booked.map((b) => b.externalId));
  });
});

describe("guardrails", () => {
  it("refuses a fourth upcoming booking", async () => {
    const personId = await person();
    for (const clock of ["08:00", "10:00", "12:00"]) {
      booked(
        await book(personId, {
          start: local(clock),
          end: local(clock).add({ hours: 1 }),
        }),
      );
    }

    const outcome = await book(personId);

    expect(outcome).toEqual({ kind: "limit", max: 3 });
  });

  it("refuses a fourth upcoming booking for the phone under a new name", async () => {
    const first = await person("Pat", "Lee");
    for (const clock of ["08:00", "10:00", "12:00"]) {
      booked(
        await book(first, {
          start: local(clock),
          end: local(clock).add({ hours: 1 }),
        }),
      );
    }

    const outcome = await book(await person("Fake", "Two"));

    expect(outcome).toEqual({ kind: "limit", max: 3 });
  });

  it("refuses a booking that overlaps one they already have", async () => {
    const personId = await person();
    booked(await book(personId, NINE, { deps: deps({ adapters: [north] }) }));
    const halfPast = { start: local("09:30"), end: local("10:30") };
    river.getOpenSlots = async () => [
      {
        courtId: "R1",
        courtName: "River Court 1",
        sharedCourt: false,
        sport: "tennis",
        activity: "TN",
        ...halfPast,
      },
    ];

    const outcome = await book(personId, halfPast, {
      deps: deps({ adapters: [river] }),
    });

    expect(outcome).toEqual({ kind: "overlap" });
  });

  it("returns the same booking when the same time is booked twice", async () => {
    const personId = await person();
    const first = booked(await book(personId));

    const second = await book(personId);

    expect(booked(second).id).toBe(first.id);
  });
});

describe("races", () => {
  it("books one court for only one of ten people booking at once", async () => {
    const onlyNorth = deps({ adapters: [north] });
    const ids = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        person("Racer", `Number${i}`, i % 2 ? PHONE : OTHER_PHONE),
      ),
    );

    const outcomes = await Promise.all(
      ids.map((id) => book(id, NINE, { deps: onlyNorth })),
    );

    expect(outcomes.filter((o) => o.kind === "booked")).toHaveLength(1);
  });

  it("leaves one active row for the court after ten people race", async () => {
    const onlyNorth = deps({ adapters: [north] });
    const ids = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        person("Racer", `Number${i}`, i % 2 ? PHONE : OTHER_PHONE),
      ),
    );

    await Promise.all(ids.map((id) => book(id, NINE, { deps: onlyNorth })));

    expect(await activeRows(NORTH)).toHaveLength(1);
  });

  it("makes one club booking when ten people race for one court", async () => {
    const onlyNorth = deps({ adapters: [north] });
    const ids = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        person("Racer", `Number${i}`, i % 2 ? PHONE : OTHER_PHONE),
      ),
    );

    await Promise.all(ids.map((id) => book(id, NINE, { deps: onlyNorth })));

    expect(north.booked.filter((b) => b.status === "active")).toHaveLength(1);
  });
});

describe("unknown outcomes", () => {
  const timeout = (club: MemoryClub, alsoBook: boolean) => {
    club.nextBook = async (request) => {
      if (alsoBook) await club.bookNow(request);
      throw new ClubError(club.clubId, "unknown_outcome", "timed out");
    };
  };

  it("says pending, naming the club, when it doesn't answer", async () => {
    timeout(north, true);

    const outcome = await book(await person());

    expect(outcome).toMatchObject({ kind: "pending", clubName: "Northside" });
  });

  it("doesn't try another club while one may have booked it", async () => {
    timeout(north, false);

    await book(await person());

    expect(river.booked).toEqual([]);
  });

  it("confirms on a check when the club did book it", async () => {
    timeout(north, true);
    const personId = await person();
    const outcome = await book(personId);
    if (outcome.kind !== "pending") throw new Error(outcome.kind);

    const checked = await checkBooking(deps(), personId, outcome.bookingId);

    expect(checked).toMatchObject({
      kind: "booked",
      booking: { status: "confirmed", clubId: NORTH },
    });
  });

  it("settles as not booked when the club has no such booking", async () => {
    timeout(north, false);
    const personId = await person();
    const outcome = await book(personId);
    if (outcome.kind !== "pending") throw new Error(outcome.kind);

    const checked = await checkBooking(deps(), personId, outcome.bookingId);

    expect(checked).toEqual({ kind: "not_booked" });
  });

  it("stays pending when the club still can't be asked", async () => {
    timeout(north, true);
    const personId = await person();
    const outcome = await book(personId);
    if (outcome.kind !== "pending") throw new Error(outcome.kind);
    north.getBookings = async () => {
      throw new ClubError(NORTH, "unavailable", "down");
    };

    const checked = await checkBooking(deps(), personId, outcome.bookingId);

    expect(checked).toEqual({ kind: "pending", clubName: "Northside" });
  });

  it("returns the pending booking when the same time is booked again", async () => {
    timeout(north, true);
    const personId = await person();
    const first = await book(personId);
    if (first.kind !== "pending") throw new Error(first.kind);

    const second = await book(personId);

    expect(second).toEqual({
      kind: "pending",
      bookingId: first.bookingId,
      clubName: "Northside",
    });
  });

  it("makes no second club booking when the same time is booked again", async () => {
    timeout(north, true);
    const personId = await person();
    await book(personId);

    await book(personId);

    expect([...north.booked, ...river.booked]).toHaveLength(1);
  });

  it("won't show one person's booking to another", async () => {
    timeout(north, true);
    const outcome = await book(await person());
    if (outcome.kind !== "pending") throw new Error(outcome.kind);
    const stranger = await person("Sam", "Stranger", OTHER_PHONE);

    const checked = await checkBooking(deps(), stranger, outcome.bookingId);

    expect(checked).toEqual({ kind: "not_found" });
  });
});
