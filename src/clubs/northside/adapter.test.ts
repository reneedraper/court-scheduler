import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Temporal } from "temporal-polyfill";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { ClubError } from "../errors";
import writeProbe from "../__fixtures__/write-probe-2026-12-17.json";
import availabilityPickleball from "./__fixtures__/availability-pickleball-2026-12-17.json";
import availabilityTennis from "./__fixtures__/availability-tennis-2026-12-17.json";
import courts from "./__fixtures__/courts.json";
import membersSearch from "./__fixtures__/members-search-by-phone.json";
import reservationTypes from "./__fixtures__/reservation-types.json";
import { createNorthsideAdapter } from "./adapter";

const BASE = "https://northside.test";
const url = (path: string) => `${BASE}${path}`;
const DATE = Temporal.PlainDate.from("2026-12-17");
const EARLY = Temporal.Instant.from("2026-12-01T00:00:00Z");

/** A recorded response from the 2026-12-15 test bookings. */
function probe(label: string) {
  const entry = writeProbe.find((e) => e.club === "n" && e.label === label);
  if (!entry) throw new Error(`no recorded Northside response "${label}"`);
  return entry;
}

const server = setupServer(
  http.get(url("/courts"), () => HttpResponse.json(courts)),
  http.get(url("/reservation-types"), () =>
    HttpResponse.json(reservationTypes),
  ),
  http.get(url("/availability"), ({ request }) => {
    const typeId = new URL(request.url).searchParams.get("typeId");
    return HttpResponse.json(
      typeId === "tennis" ? availabilityTennis : availabilityPickleball,
    );
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const adapter = createNorthsideAdapter({
  clubId: "northside",
  baseUrl: BASE,
  apiKey: "test-key",
});

const bookRequest = {
  courtId: "A-T1",
  activity: "tennis",
  start: Temporal.Instant.from("2026-12-17T15:00:00Z"),
  end: Temporal.Instant.from("2026-12-17T16:00:00Z"),
  memberExternalId: "mb_7d1w5k",
};

describe("Northside getOpenSlots", () => {
  it("returns every recorded tennis slot", async () => {
    const slots = await adapter.getOpenSlots(DATE, "tennis", EARLY);
    expect(slots).toHaveLength(availabilityTennis.slots.length);
  });

  it("translates a slot into our model", async () => {
    const [first] = await adapter.getOpenSlots(DATE, "tennis", EARLY);
    expect(first).toEqual({
      courtId: "A-T1",
      courtName: "Tennis Court 1",
      sharedCourt: false,
      sport: "tennis",
      activity: "tennis",
      start: Temporal.Instant.from("2026-12-17T15:00:00Z"),
      end: Temporal.Instant.from("2026-12-17T16:00:00Z"),
    });
  });

  it("asks only for the reservation types of the requested sport", async () => {
    const asked: string[] = [];
    server.use(
      http.get(url("/availability"), ({ request }) => {
        asked.push(new URL(request.url).searchParams.get("typeId") ?? "");
        return HttpResponse.json(availabilityPickleball);
      }),
    );
    await adapter.getOpenSlots(DATE, "pickleball", EARLY);
    expect(asked).toEqual(["pickleball"]);
  });

  it("leaves out slots starting at or before now", async () => {
    const now = Temporal.Instant.from("2026-12-17T15:00:00Z");
    const slots = await adapter.getOpenSlots(DATE, "tennis", now);
    expect(slots.every((s) => Temporal.Instant.compare(s.start, now) > 0)).toBe(
      true,
    );
    expect(slots).toHaveLength(
      availabilityTennis.slots.filter((s) => s.start > "2026-12-17T15:00:00Z")
        .length,
    );
  });

  it("ignores fields it doesn't use", async () => {
    server.use(
      http.get(url("/courts"), () =>
        HttpResponse.json({
          courts: courts.courts.map((c) => ({
            ...c,
            surface: "clay",
            lights: true,
          })),
        }),
      ),
    );
    await expect(
      adapter.getOpenSlots(DATE, "tennis", EARLY),
    ).resolves.toHaveLength(availabilityTennis.slots.length);
  });

  it("throws an unavailable ClubError when the club returns 503", async () => {
    server.use(
      http.get(url("/courts"), () => new HttpResponse(null, { status: 503 })),
    );
    await expect(
      adapter.getOpenSlots(DATE, "tennis", EARLY),
    ).rejects.toMatchObject({
      name: "ClubError",
      kind: "unavailable",
    });
  });

  it("throws an auth ClubError when the club refuses the key", async () => {
    server.use(
      http.get(url("/courts"), () =>
        HttpResponse.json({ error: { code: "unauthorized" } }, { status: 401 }),
      ),
    );
    await expect(
      adapter.getOpenSlots(DATE, "tennis", EARLY),
    ).rejects.toMatchObject({ kind: "auth" });
  });

  it("throws a bad_response ClubError when a slot has no time zone", async () => {
    server.use(
      http.get(url("/availability"), () =>
        HttpResponse.json({
          slots: [
            {
              courtId: "A-T1",
              start: "2026-12-17T15:00:00",
              end: "2026-12-17T16:00:00",
            },
          ],
        }),
      ),
    );
    await expect(
      adapter.getOpenSlots(DATE, "tennis", EARLY),
    ).rejects.toMatchObject({ kind: "bad_response" });
  });

  it("throws an unavailable ClubError when the network fails", async () => {
    server.use(http.get(url("/courts"), () => HttpResponse.error()));
    await expect(adapter.getOpenSlots(DATE, "tennis", EARLY)).rejects.toSatisfy(
      (error) => error instanceof ClubError && error.kind === "unavailable",
    );
  });
});

describe("Northside book", () => {
  it("returns the booking when the club confirms it", async () => {
    server.use(
      http.post(url("/bookings"), () =>
        HttpResponse.json(probe("book").response, { status: 201 }),
      ),
    );
    const result = await adapter.book(bookRequest);
    expect(result).toEqual({
      kind: "booked",
      booking: {
        externalId: "bk_302a07a8a8f8",
        courtId: "A-T1",
        activity: "tennis",
        start: Temporal.Instant.from("2026-12-17T15:00:00Z"),
        end: Temporal.Instant.from("2026-12-17T16:00:00Z"),
        status: "active",
      },
    });
  });

  it("sends the club's field names with a UTC start", async () => {
    let sent: unknown;
    server.use(
      http.post(url("/bookings"), async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(probe("book").response, { status: 201 });
      }),
    );
    await adapter.book(bookRequest);
    expect(sent).toEqual({
      courtId: "A-T1",
      typeId: "tennis",
      start: "2026-12-17T15:00:00Z",
      memberId: "mb_7d1w5k",
    });
  });

  it("returns slot_taken on the club's 409", async () => {
    const recorded = probe("book same slot again");
    server.use(
      http.post(url("/bookings"), () =>
        HttpResponse.json(recorded.response, { status: recorded.status }),
      ),
    );
    await expect(adapter.book(bookRequest)).resolves.toEqual({
      kind: "slot_taken",
    });
  });

  it("returns rejected with the club's code on a 400", async () => {
    const recorded = probe("book off-grid start");
    server.use(
      http.post(url("/bookings"), () =>
        HttpResponse.json(recorded.response, { status: recorded.status }),
      ),
    );
    await expect(adapter.book(bookRequest)).resolves.toEqual({
      kind: "rejected",
      reason: "invalid_slot_start",
      message: "start must match a slot returned by GET /availability",
    });
  });

  it("throws unknown_outcome when the club returns 500, because it may have booked", async () => {
    server.use(
      http.post(
        url("/bookings"),
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    await expect(adapter.book(bookRequest)).rejects.toMatchObject({
      kind: "unknown_outcome",
    });
  });

  it("throws unknown_outcome when the connection drops", async () => {
    server.use(http.post(url("/bookings"), () => HttpResponse.error()));
    await expect(adapter.book(bookRequest)).rejects.toMatchObject({
      kind: "unknown_outcome",
    });
  });
});

describe("Northside members", () => {
  it("searches with the national digits", async () => {
    let phone: string | null = null;
    server.use(
      http.get(url("/members"), ({ request }) => {
        phone = new URL(request.url).searchParams.get("phone");
        return HttpResponse.json(membersSearch);
      }),
    );
    await adapter.findMembersByPhone("+13035550142");
    expect(phone).toBe("3035550142");
  });

  it("normalizes each found member's phone to E.164", async () => {
    server.use(
      http.get(url("/members"), () => HttpResponse.json(membersSearch)),
    );
    const [member] = await adapter.findMembersByPhone("+13035550142");
    expect(member.phoneE164).toBe("+13035550142");
  });

  it("returns exists with the club's id on a duplicate member", async () => {
    server.use(
      http.post(url("/members"), () =>
        HttpResponse.json(
          {
            error: {
              code: "member_exists",
              message: "already exists",
              memberId: "mb_7d1w5k",
            },
          },
          { status: 409 },
        ),
      ),
    );
    const result = await adapter.createMember({
      firstName: "Dana",
      lastName: "Whitfield",
      phone: "+13035550142",
    });
    expect(result).toEqual({ kind: "exists", externalId: "mb_7d1w5k" });
  });

  it("returns null for an unknown member id", async () => {
    server.use(
      http.get(url("/members/mb_nope"), () =>
        HttpResponse.json({ error: { code: "not_found" } }, { status: 404 }),
      ),
    );
    await expect(adapter.getMember("mb_nope")).resolves.toBeNull();
  });
});

describe("Northside cancel", () => {
  it("returns cancelled on 204", async () => {
    server.use(
      http.delete(
        url("/bookings/bk_302a07a8a8f8"),
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    await expect(adapter.cancel("bk_302a07a8a8f8")).resolves.toEqual({
      kind: "cancelled",
    });
  });

  it("returns not_found on 404", async () => {
    server.use(
      http.delete(url("/bookings/bk_nope"), () =>
        HttpResponse.json({ error: { code: "not_found" } }, { status: 404 }),
      ),
    );
    await expect(adapter.cancel("bk_nope")).resolves.toEqual({
      kind: "not_found",
    });
  });
});

describe("Northside getBookings", () => {
  it("reports a cancelled booking as cancelled", async () => {
    server.use(
      http.get(url("/bookings"), () =>
        HttpResponse.json(probe("list after cancel").response),
      ),
    );
    const [booking] = await adapter.getBookings(DATE);
    expect(booking.status).toBe("cancelled");
  });

  it("treats an unknown booking status as active, the safe side", async () => {
    const recorded = probe("list our bookings").response as {
      bookings: object[];
    };
    server.use(
      http.get(url("/bookings"), () =>
        HttpResponse.json({
          bookings: [{ ...recorded.bookings[0], status: "pending_payment" }],
        }),
      ),
    );
    const [booking] = await adapter.getBookings(DATE);
    expect(booking.status).toBe("active");
  });
});
