// Drives our real Riverside client and adapter against the fake, so each
// test checks the fake copies the real club and the adapter reads it.
import { Temporal } from "temporal-polyfill";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createRiversideAdapter } from "@/clubs/riverside/adapter";
import { createRiversideClient } from "@/clubs/riverside/client";
import { toE164, type E164 } from "@/features/identity/phone";

import { Clock, serveFakeClub, type RunningFakeClub } from "./core.ts";
import { createFakeRiverside } from "./riverside.ts";

const KEY = "test-key";
const ZONE = "America/Denver";
/** Wednesday 05:00 in Denver: the whole of Thursday is still ahead. */
const NOW = Temporal.Instant.from("2026-12-16T12:00:00Z");
const THURSDAY = Temporal.PlainDate.from("2026-12-17");
const SEVEN_AM = Temporal.Instant.from("2026-12-17T14:00:00Z");

const clock = new Clock();
const fake = createFakeRiverside({ apiKey: KEY, clock });
let server: RunningFakeClub;
let client: ReturnType<typeof createRiversideClient>;
let adapter: ReturnType<typeof createRiversideAdapter>;

beforeAll(async () => {
  server = await serveFakeClub(fake, clock, 0);
  const config = {
    clubId: "riverside",
    baseUrl: server.url,
    apiKey: KEY,
    timeZone: ZONE,
  };
  client = createRiversideClient(config);
  adapter = createRiversideAdapter(config, {
    client,
    // The real store syncs into Postgres; here, read the club directly.
    members: {
      async findByPhone(phone: E164) {
        const { members } = await client.listMembers({
          page: 1,
          pageSize: 100,
        });
        return members
          .filter((m) => toE164(m.phone) === phone)
          .map((m) => ({
            externalId: String(m.memberNumber),
            firstName: m.firstName,
            lastName: m.lastName,
            phoneRaw: m.phone,
            phoneE164: toE164(m.phone),
            email: m.email ?? null,
            birthDate: m.dateOfBirth ?? null,
          }));
      },
    },
  });
});
afterAll(() => server.close());
beforeEach(() => {
  fake.reset();
  clock.pin(NOW);
});

function tennisAt(start: Temporal.Instant, member = "20002") {
  return {
    courtId: "1",
    activity: "TN",
    start,
    end: start.add({ minutes: 60 }),
    memberExternalId: member,
  };
}

function local(instant: Temporal.Instant): string {
  return instant.toZonedDateTimeISO(ZONE).toString({ timeZoneName: "never" });
}

async function frontDeskBooks(start: Temporal.Instant): Promise<number> {
  const response = await fetch(`${server.url}/__fake/front-desk`, {
    method: "POST",
    body: JSON.stringify({
      courtNumber: 1,
      activity: "TN",
      start: local(start),
      length: 60,
      memberNumber: 20001,
    }),
  });
  const body = (await response.json()) as { reservationId: number };
  return body.reservationId;
}

describe("fake Riverside quirks copied from the real club", () => {
  it("accepts a double booking of the same court and time", async () => {
    const reservation = {
      courtNumber: 1,
      activity: "TN",
      start: local(SEVEN_AM),
      length: 60,
      memberNumber: 20002,
    };

    const first = await client.createReservation(reservation);
    const second = await client.createReservation(reservation);

    expect([first.ok, second.ok]).toEqual([true, true]);
  });

  it("gives each reservation a higher id than the one before", async () => {
    const reservation = {
      courtNumber: 1,
      activity: "TN",
      start: local(SEVEN_AM),
      length: 60,
      memberNumber: 20002,
    };

    const first = await client.createReservation(reservation);
    const second = await client.createReservation(reservation);

    const ids = [first, second].map((r) =>
      r.ok ? r.reservation.reservationId : 0,
    );
    expect(ids).toEqual([102943, 102944]);
  });

  it("keeps a cancelled reservation on the schedule, marked cancelled", async () => {
    const created = await client.createReservation({
      courtNumber: 1,
      activity: "TN",
      start: local(SEVEN_AM),
      length: 60,
      memberNumber: 20002,
    });
    await client.cancelReservation(
      created.ok ? created.reservation.reservationId : 0,
    );

    const schedule = await client.getSchedule("2026-12-17");

    expect(schedule.map((r) => r.status)).toEqual(["cancelled"]);
  });

  it("leaves member numbers out of the schedule", async () => {
    await frontDeskBooks(SEVEN_AM);

    const response = await fetch(`${server.url}/v1/schedule?date=2026-12-17`, {
      headers: { "X-Api-Key": KEY },
    });
    const { reservations } = (await response.json()) as {
      reservations: Record<string, unknown>[];
    };

    expect(Object.keys(reservations[0])).not.toContain("memberNumber");
  });

  it("stores a new member's phone exactly as sent", async () => {
    const created = await client.createMember({
      firstName: "Ada",
      lastName: "Park",
      phone: "303.555.0199",
    });

    expect(created.ok && created.member.phone).toBe("303.555.0199");
  });

  it("lists a new member to a sync that asks for changes since before it", async () => {
    const before = local(clock.now());
    clock.pin(NOW.add({ minutes: 1 }));
    await client.createMember({
      firstName: "Ada",
      lastName: "Park",
      phone: "303-555-0199",
    });

    const { members } = await client.listMembers({
      updatedSince: before,
      page: 1,
      pageSize: 50,
    });

    expect(members.map((m) => `${m.memberNumber} ${m.firstName}`)).toEqual([
      "20019 Ada",
    ]);
  });
});

describe("fake Riverside open slots", () => {
  it("offers 15-minute starts from opening to the last hour on a weekday", async () => {
    const slots = await adapter.getOpenSlots(THURSDAY, "tennis", NOW);

    const court1 = slots
      .filter((slot) => slot.courtId === "1")
      .map((slot) =>
        slot.start
          .toZonedDateTimeISO(ZONE)
          .toPlainTime()
          .toString({ smallestUnit: "minute" }),
      );
    expect(court1.slice(0, 3)).toEqual(["07:00", "07:15", "07:30"]);
    expect(court1.at(-1)).toBe("21:00");
  });

  it("leaves out times that overlap a front-desk reservation", async () => {
    await frontDeskBooks(SEVEN_AM);

    const slots = await adapter.getOpenSlots(THURSDAY, "tennis", NOW);

    const court1 = slots
      .filter((slot) => slot.courtId === "1")
      .map((slot) =>
        slot.start
          .toZonedDateTimeISO(ZONE)
          .toPlainTime()
          .toString({ smallestUnit: "minute" }),
      );
    expect(court1[0]).toBe("08:00");
  });
});

describe("fake Riverside booking through the adapter", () => {
  it("books an open time", async () => {
    const result = await adapter.book(tennisAt(SEVEN_AM));

    expect(result).toMatchObject({
      kind: "booked",
      booking: { courtId: "1", status: "active" },
    });
  });

  it("reports a time the front desk took as taken, without booking over it", async () => {
    await frontDeskBooks(SEVEN_AM);

    const result = await adapter.book(tennisAt(SEVEN_AM));
    const schedule = await client.getSchedule("2026-12-17");

    expect(result).toEqual({ kind: "slot_taken" });
    expect(schedule.filter((r) => r.status === "booked")).toHaveLength(1);
  });

  it("leaves exactly one active reservation when ten bookings race for one time", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => adapter.book(tennisAt(SEVEN_AM))),
    );
    const schedule = await client.getSchedule("2026-12-17");

    expect(results.filter((r) => r.kind === "booked")).toHaveLength(1);
    expect(schedule.filter((r) => r.status === "booked")).toHaveLength(1);
  });

  it("rejects a reservation that ends after closing", async () => {
    const result = await adapter.book(
      tennisAt(Temporal.Instant.from("2026-12-18T04:30:00Z")),
    ); // 21:30

    expect(result).toMatchObject({ kind: "rejected", reason: "outside_hours" });
  });

  it("refuses to cancel a reservation made at the front desk", async () => {
    const theirs = await frontDeskBooks(SEVEN_AM);

    expect(await adapter.cancel(String(theirs))).toEqual({ kind: "forbidden" });
  });

  it("cancels our reservation, and cancelling it again also succeeds", async () => {
    const booked = await adapter.book(tennisAt(SEVEN_AM));
    const id = booked.kind === "booked" ? booked.booking.externalId : "";

    expect(await adapter.cancel(id)).toEqual({ kind: "cancelled" });
    expect(await adapter.cancel(id)).toEqual({ kind: "cancelled" });
  });
});

describe("fake Riverside members", () => {
  it("finds both Whitfields by their shared family phone", async () => {
    const members = await adapter.findMembersByPhone("+17205550117" as E164);

    expect(members.map((m) => m.externalId).sort()).toEqual(["20002", "20003"]);
  });
});
