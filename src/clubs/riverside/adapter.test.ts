import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Temporal } from "temporal-polyfill";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import writeProbe from "../__fixtures__/write-probe-2026-12-17.json";
import activities from "./__fixtures__/activities.json";
import facility from "./__fixtures__/facility.json";
import schedule from "./__fixtures__/schedule-2026-12-17.json";
import { createRiversideAdapter } from "./adapter";

const BASE = "https://riverside.test";
const url = (path: string) => `${BASE}${path}`;
const DATE = Temporal.PlainDate.from("2026-12-17");
const EARLY = Temporal.Instant.from("2026-12-01T00:00:00Z");

/** A recorded response from the 2026-12-15 test bookings. */
function probe(label: string) {
  const entry = writeProbe.find((e) => e.club === "r" && e.label === label);
  if (!entry) throw new Error(`no recorded Riverside response "${label}"`);
  return entry;
}

type Reservation = (typeof schedule.reservations)[number];

/** Our recorded booking: court 1, tennis, 07:00–08:00 Denver, id 102940. */
const OURS = probe("book").response as Reservation & { memberNumber: number };
const asBooked = (r: Reservation) => ({ ...r, status: "booked" });

/** The real schedule for the day, plus any extra reservations. */
function scheduleWith(...extra: Reservation[]) {
  return {
    date: schedule.date,
    reservations: [...schedule.reservations, ...extra],
  };
}

const server = setupServer(
  http.get(url("/v1/facility"), () => HttpResponse.json(facility)),
  http.get(url("/v1/activities"), () => HttpResponse.json(activities)),
  http.get(url("/v1/schedule"), () => HttpResponse.json(schedule)),
);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const adapter = createRiversideAdapter(
  {
    clubId: "riverside",
    baseUrl: BASE,
    apiKey: "test-key",
    timeZone: "America/Denver",
  },
  { members: { findByPhone: () => Promise.resolve([]) } },
);

const bookRequest = {
  courtId: "1",
  activity: "TN",
  start: Temporal.Instant.from("2026-12-17T14:00:00Z"), // 07:00 Denver
  end: Temporal.Instant.from("2026-12-17T15:00:00Z"),
  memberExternalId: "20002",
};

/**
 * Serves the schedule before booking, then a different one after, and
 * records what was booked and cancelled.
 */
function bookingScenario(options: {
  before?: object;
  after?: object | (() => Response);
  cancelStatus?: number;
}) {
  const calls = {
    scheduleReads: 0,
    booked: [] as unknown[],
    cancelled: [] as string[],
  };
  server.use(
    http.get(url("/v1/schedule"), () => {
      calls.scheduleReads++;
      if (calls.scheduleReads === 1)
        return HttpResponse.json(options.before ?? schedule);
      const after = options.after ?? scheduleWith(asBooked(OURS));
      return typeof after === "function" ? after() : HttpResponse.json(after);
    }),
    http.post(url("/v1/reservations"), async ({ request }) => {
      calls.booked.push(await request.json());
      return HttpResponse.json(OURS, { status: 201 });
    }),
    http.post(url("/v1/reservations/:id/cancel"), ({ params }) => {
      calls.cancelled.push(String(params.id));
      const status = options.cancelStatus ?? 200;
      return status === 200
        ? HttpResponse.json({ ...OURS, status: "cancelled" })
        : new HttpResponse(null, { status });
    }),
  );
  return calls;
}

describe("Riverside getOpenSlots", () => {
  it("offers tennis only as the TN activity", async () => {
    const slots = await adapter.getOpenSlots(DATE, "tennis", EARLY);
    expect(new Set(slots.map((s) => s.activity))).toEqual(new Set(["TN"]));
  });

  it("offers pickleball as both PB and PB90", async () => {
    const slots = await adapter.getOpenSlots(DATE, "pickleball", EARLY);
    expect(new Set(slots.map((s) => s.activity))).toEqual(
      new Set(["PB", "PB90"]),
    );
  });

  it("leaves out activities with a code it doesn't know", async () => {
    server.use(
      http.get(url("/v1/activities"), () =>
        HttpResponse.json({
          activities: [
            ...activities.activities,
            { code: "SQ", label: "Squash", length: 45 },
          ],
        }),
      ),
    );
    const slots = [
      ...(await adapter.getOpenSlots(DATE, "tennis", EARLY)),
      ...(await adapter.getOpenSlots(DATE, "pickleball", EARLY)),
    ];
    expect(slots.some((s) => s.activity === "SQ")).toBe(false);
  });

  it("does not offer court 1 at 08:30, where the real schedule has a booking", async () => {
    const slots = await adapter.getOpenSlots(DATE, "tennis", EARLY);
    const blocked = slots.filter(
      (s) =>
        s.courtId === "1" &&
        s.start.equals(Temporal.Instant.from("2026-12-17T15:30:00Z")),
    );
    expect(blocked).toEqual([]);
  });

  it("offers court 1 at 07:00, where only cancelled reservations sit", async () => {
    const slots = await adapter.getOpenSlots(DATE, "tennis", EARLY);
    const at7 = slots.filter(
      (s) => s.courtId === "1" && s.start.equals(bookRequest.start),
    );
    expect(at7).toHaveLength(1);
  });
});

describe("Riverside book", () => {
  it("returns the booking when nothing conflicts before or after", async () => {
    bookingScenario({});
    const result = await adapter.book(bookRequest);
    expect(result).toEqual({
      kind: "booked",
      booking: {
        externalId: "102940",
        courtId: "1",
        activity: "TN",
        start: bookRequest.start,
        end: bookRequest.end,
        status: "active",
      },
    });
  });

  it("sends a club-local start with its offset, and the length in minutes", async () => {
    const calls = bookingScenario({});
    await adapter.book(bookRequest);
    expect(calls.booked).toEqual([
      {
        courtNumber: 1,
        activity: "TN",
        start: "2026-12-17T07:00:00-07:00",
        length: 60,
        memberNumber: 20002,
      },
    ]);
  });

  it("returns slot_taken without booking when the schedule already shows a conflict", async () => {
    const earlier = {
      ...asBooked(OURS),
      reservationId: 102999,
      start: "2026-12-17T07:30:00-07:00",
    };
    const calls = bookingScenario({ before: scheduleWith(earlier) });
    const result = await adapter.book(bookRequest);
    expect({ result, booked: calls.booked }).toEqual({
      result: { kind: "slot_taken" },
      booked: [],
    });
  });

  it("cancels its own booking and returns slot_taken when an earlier reservation overlaps after booking", async () => {
    const earlier = {
      ...asBooked(OURS),
      reservationId: OURS.reservationId - 1,
      start: "2026-12-17T07:15:00-07:00",
    };
    const calls = bookingScenario({
      after: scheduleWith(asBooked(OURS), earlier),
    });
    const result = await adapter.book(bookRequest);
    expect({ result, cancelled: calls.cancelled }).toEqual({
      result: { kind: "slot_taken" },
      cancelled: [String(OURS.reservationId)],
    });
  });

  it("keeps its booking when the overlapping reservation came later", async () => {
    const later = { ...asBooked(OURS), reservationId: OURS.reservationId + 1 };
    const calls = bookingScenario({
      after: scheduleWith(asBooked(OURS), later),
    });
    const result = await adapter.book(bookRequest);
    expect({ kind: result.kind, cancelled: calls.cancelled }).toEqual({
      kind: "booked",
      cancelled: [],
    });
  });

  it("ignores an earlier reservation on another court", async () => {
    const otherCourt = {
      ...asBooked(OURS),
      reservationId: OURS.reservationId - 1,
      courtNumber: 2,
    };
    bookingScenario({ after: scheduleWith(asBooked(OURS), otherCourt) });
    await expect(adapter.book(bookRequest)).resolves.toMatchObject({
      kind: "booked",
    });
  });

  it("ignores an earlier back-to-back reservation ending at our start", async () => {
    const before = {
      ...asBooked(OURS),
      reservationId: OURS.reservationId - 1,
      start: "2026-12-17T06:00:00-07:00",
    };
    bookingScenario({ after: scheduleWith(asBooked(OURS), before) });
    await expect(adapter.book(bookRequest)).resolves.toMatchObject({
      kind: "booked",
    });
  });

  it("reports the orphaned booking when it loses the race and can't cancel", async () => {
    const earlier = {
      ...asBooked(OURS),
      reservationId: OURS.reservationId - 1,
    };
    bookingScenario({
      after: scheduleWith(asBooked(OURS), earlier),
      cancelStatus: 500,
    });
    await expect(adapter.book(bookRequest)).resolves.toEqual({
      kind: "slot_taken",
      orphanedExternalId: String(OURS.reservationId),
    });
  });

  it("keeps the booking when the check after booking fails", async () => {
    bookingScenario({ after: () => new HttpResponse(null, { status: 503 }) });
    await expect(adapter.book(bookRequest)).resolves.toMatchObject({
      kind: "booked",
    });
  });

  it("returns rejected with Riverside's reason when outside opening hours", async () => {
    const recorded = probe("book before opening 06:00");
    server.use(
      http.post(url("/v1/reservations"), () =>
        HttpResponse.json(recorded.response, { status: recorded.status }),
      ),
    );
    await expect(adapter.book(bookRequest)).resolves.toEqual({
      kind: "rejected",
      reason: "outside_hours",
      message: "reservation must fit inside opening hours",
    });
  });

  it("throws unknown_outcome when the booking call times out or drops", async () => {
    server.use(http.post(url("/v1/reservations"), () => HttpResponse.error()));
    await expect(adapter.book(bookRequest)).rejects.toMatchObject({
      kind: "unknown_outcome",
    });
  });

  it("throws unavailable without booking when the first schedule check fails", async () => {
    const calls = bookingScenario({ before: undefined });
    server.use(
      http.get(
        url("/v1/schedule"),
        () => new HttpResponse(null, { status: 503 }),
      ),
    );
    await expect(adapter.book(bookRequest)).rejects.toMatchObject({
      kind: "unavailable",
    });
    expect(calls.booked).toEqual([]);
  });

  it("returns rejected without calling the club for a non-numeric court id", async () => {
    await expect(
      adapter.book({ ...bookRequest, courtId: "A-T1" }),
    ).resolves.toMatchObject({
      kind: "rejected",
      reason: "invalid_id",
    });
  });
});

describe("Riverside cancel", () => {
  it("returns cancelled on 200", async () => {
    server.use(
      http.post(url("/v1/reservations/102940/cancel"), () =>
        HttpResponse.json(probe("cancel").response),
      ),
    );
    await expect(adapter.cancel("102940")).resolves.toEqual({
      kind: "cancelled",
    });
  });

  it("returns forbidden when the reservation belongs to another member", async () => {
    server.use(
      http.post(url("/v1/reservations/102918/cancel"), () =>
        HttpResponse.json(
          { status: "error", reason: "forbidden", detail: "not yours" },
          { status: 403 },
        ),
      ),
    );
    await expect(adapter.cancel("102918")).resolves.toEqual({
      kind: "forbidden",
    });
  });

  it("returns not_found for a non-numeric id without calling the club", async () => {
    await expect(adapter.cancel("bk_302a07a8a8f8")).resolves.toEqual({
      kind: "not_found",
    });
  });
});

describe("Riverside getBookings", () => {
  it("reports the real schedule's cancelled reservations as cancelled", async () => {
    const bookings = await adapter.getBookings(DATE);
    const ours = bookings.filter((b) =>
      ["102940", "102941", "102942"].includes(b.externalId),
    );
    expect(ours.map((b) => b.status)).toEqual([
      "cancelled",
      "cancelled",
      "cancelled",
    ]);
  });

  it("works out each reservation's end from its length", async () => {
    const bookings = await adapter.getBookings(DATE);
    const pb90 = bookings.find((b) => b.externalId === "102919");
    expect(pb90?.end.toString()).toBe("2026-12-17T20:00:00Z"); // 11:30 + 90 min, Denver
  });
});

describe("Riverside getMember", () => {
  it("returns null for a non-numeric id without calling the club", async () => {
    await expect(adapter.getMember("mb_7d1w5k")).resolves.toBeNull();
  });
});
