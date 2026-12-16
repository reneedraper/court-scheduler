// Drives our real Northside adapter against the fake, so each test checks
// the fake copies the real club and the adapter reads it correctly.
import { Temporal } from "temporal-polyfill";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createNorthsideAdapter } from "@/clubs/northside/adapter";
import type { E164 } from "@/features/identity/phone";

import { Clock, serveFakeClub, type RunningFakeClub } from "./core.ts";
import { createFakeNorthside } from "./northside.ts";

const KEY = "test-key";
/** Wednesday 05:00 in Denver: the whole of Thursday is still ahead. */
const NOW = Temporal.Instant.from("2026-12-16T12:00:00Z");
const THURSDAY = Temporal.PlainDate.from("2026-12-17");
/** Thursday 08:00 in Denver, the first slot of the day. */
const EIGHT_AM = Temporal.Instant.from("2026-12-17T15:00:00Z");
const NINE_AM = Temporal.Instant.from("2026-12-17T16:00:00Z");

const clock = new Clock();
const fake = createFakeNorthside({ apiKey: KEY, clock });
let server: RunningFakeClub;
let adapter: ReturnType<typeof createNorthsideAdapter>;

beforeAll(async () => {
  server = await serveFakeClub(fake, clock, 0);
  adapter = createNorthsideAdapter({
    clubId: "northside",
    baseUrl: server.url,
    apiKey: KEY,
  });
});
afterAll(() => server.close());
beforeEach(() => {
  fake.reset();
  clock.pin(NOW);
});

function localTimes(
  slots: { courtId: string; start: Temporal.Instant }[],
  courtId: string,
) {
  return slots
    .filter((slot) => slot.courtId === courtId)
    .map((slot) =>
      slot.start
        .toZonedDateTimeISO("America/Denver")
        .toPlainTime()
        .toString({ smallestUnit: "minute" }),
    );
}

function tennisAt(start: Temporal.Instant, memberExternalId = "mb_7d1w5k") {
  return {
    courtId: "A-T1",
    activity: "tennis",
    start,
    end: start.add({ minutes: 60 }),
    memberExternalId,
  };
}

async function frontDeskBooks(start: Temporal.Instant): Promise<void> {
  const response = await fetch(`${server.url}/__fake/front-desk`, {
    method: "POST",
    body: JSON.stringify({
      courtId: "A-T1",
      typeId: "tennis",
      start: start.toString(),
      memberId: "mb_4q8x2m",
    }),
  });
  expect(response.status).toBe(201);
}

describe("fake Northside open slots", () => {
  it("starts tennis on the hour from 8:00 to 20:00 on each tennis court", async () => {
    const slots = await adapter.getOpenSlots(THURSDAY, "tennis", NOW);

    const hours = Array.from(
      { length: 13 },
      (_, i) => `${String(8 + i).padStart(2, "0")}:00`,
    );
    expect(localTimes(slots, "A-T1")).toEqual(hours);
    expect(localTimes(slots, "A-T2")).toEqual(hours);
  });

  it("starts pickleball on a 45-minute grid from 8:00, the last ending by 21:00", async () => {
    const slots = await adapter.getOpenSlots(THURSDAY, "pickleball", NOW);

    const times = localTimes(slots, "A-P1");
    expect(times.slice(0, 4)).toEqual(["08:00", "08:45", "09:30", "10:15"]);
    expect(times.at(-1)).toBe("20:00");
    expect(times).toHaveLength(17);
  });

  it("leaves out slots that have already started", async () => {
    clock.pin(Temporal.Instant.from("2026-12-17T16:30:00Z")); // 9:30

    const slots = await adapter.getOpenSlots(THURSDAY, "tennis", clock.now());

    expect(localTimes(slots, "A-T1")[0]).toBe("10:00");
  });

  it("leaves out a slot the front desk booked", async () => {
    await frontDeskBooks(EIGHT_AM);

    const slots = await adapter.getOpenSlots(THURSDAY, "tennis", NOW);

    expect(localTimes(slots, "A-T1")[0]).toBe("09:00");
  });
});

describe("fake Northside booking", () => {
  it("books an open slot, ending one reservation length later", async () => {
    const result = await adapter.book(tennisAt(EIGHT_AM));

    expect(result).toMatchObject({
      kind: "booked",
      booking: { courtId: "A-T1", activity: "tennis", status: "active" },
    });
    expect(result.kind === "booked" && result.booking.end.equals(NINE_AM)).toBe(
      true,
    );
  });

  it("refuses a second booking of the same slot", async () => {
    await adapter.book(tennisAt(EIGHT_AM));

    const second = await adapter.book(tennisAt(EIGHT_AM, "mb_7d1w6e"));

    expect(second).toEqual({ kind: "slot_taken" });
  });

  it("refuses a slot the front desk booked", async () => {
    await frontDeskBooks(EIGHT_AM);

    expect(await adapter.book(tennisAt(EIGHT_AM))).toEqual({
      kind: "slot_taken",
    });
  });

  it("allows back-to-back bookings on one court", async () => {
    await adapter.book(tennisAt(EIGHT_AM));

    const next = await adapter.book(tennisAt(NINE_AM));

    expect(next.kind).toBe("booked");
  });

  it("rejects a start that isn't on the slot grid", async () => {
    const result = await adapter.book(tennisAt(EIGHT_AM.add({ minutes: 30 })));

    expect(result).toMatchObject({
      kind: "rejected",
      reason: "invalid_slot_start",
    });
  });

  it("gives exactly one booking to ten simultaneous requests for one slot", async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () => adapter.book(tennisAt(EIGHT_AM))),
    );

    expect(results.filter((r) => r.kind === "booked")).toHaveLength(1);
    expect(results.filter((r) => r.kind === "slot_taken")).toHaveLength(9);
  });
});

describe("fake Northside bookings and cancel", () => {
  it("lists only bookings made with our key", async () => {
    await frontDeskBooks(EIGHT_AM);
    const ours = await adapter.book(tennisAt(NINE_AM));

    const listed = await adapter.getBookings(THURSDAY);

    expect(listed.map((b) => b.externalId)).toEqual([
      ours.kind === "booked" ? ours.booking.externalId : "",
    ]);
  });

  it("cancels a booking, and cancelling it again also succeeds", async () => {
    const booked = await adapter.book(tennisAt(EIGHT_AM));
    const id = booked.kind === "booked" ? booked.booking.externalId : "";

    expect(await adapter.cancel(id)).toEqual({ kind: "cancelled" });
    expect(await adapter.cancel(id)).toEqual({ kind: "cancelled" });
  });

  it("keeps a cancelled booking in the list, marked cancelled", async () => {
    const booked = await adapter.book(tennisAt(EIGHT_AM));
    await adapter.cancel(
      booked.kind === "booked" ? booked.booking.externalId : "",
    );

    const [listed] = await adapter.getBookings(THURSDAY);

    expect(listed.status).toBe("cancelled");
  });

  it("frees the slot when a booking is cancelled", async () => {
    const booked = await adapter.book(tennisAt(EIGHT_AM));
    await adapter.cancel(
      booked.kind === "booked" ? booked.booking.externalId : "",
    );

    const again = await adapter.book(tennisAt(EIGHT_AM, "mb_7d1w6e"));

    expect(again.kind).toBe("booked");
  });

  it("reports an unknown booking as not found", async () => {
    expect(await adapter.cancel("bk_000000000999")).toEqual({
      kind: "not_found",
    });
  });
});

describe("fake Northside members", () => {
  it("finds both Whitfields by their shared family phone", async () => {
    const members = await adapter.findMembersByPhone("+17205550117" as E164);

    expect(members.map((m) => m.externalId).sort()).toEqual([
      "mb_7d1w5k",
      "mb_7d1w6e",
    ]);
  });

  it("returns the existing member's id when creating a duplicate", async () => {
    const result = await adapter.createMember({
      firstName: "dana",
      lastName: "WHITFIELD",
      phone: "+17205550117" as E164,
    });

    expect(result).toEqual({ kind: "exists", externalId: "mb_7d1w5k" });
  });

  it("creates a new member who can then be found by phone", async () => {
    const created = await adapter.createMember({
      firstName: "Ada",
      lastName: "Park",
      phone: "+13035550199" as E164,
    });

    const found = await adapter.findMembersByPhone("+13035550199" as E164);

    expect(found.map((m) => m.externalId)).toEqual([
      created.kind === "created" ? created.member.externalId : "",
    ]);
  });
});

describe("fake Northside auth", () => {
  it("refuses a request with the wrong key", async () => {
    const response = await fetch(`${server.url}/courts`, {
      headers: { Authorization: "Bearer wrong" },
    });

    expect(response.status).toBe(401);
  });
});
