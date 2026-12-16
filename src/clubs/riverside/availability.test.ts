import fc from "fast-check";
import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";

import type { Sport } from "../adapter";
import { computeOpenSlots, type RiversideDay } from "./availability";

const TZ = "America/Denver";
const THURSDAY = Temporal.PlainDate.from("2026-12-17");
/** Long before the day, so no slot counts as already started. */
const EARLY = Temporal.Instant.from("2026-12-01T00:00:00Z");

/** A club-local time on THURSDAY as an instant. */
function local(clock: string, date = THURSDAY): Temporal.Instant {
  return date
    .toZonedDateTime({
      timeZone: TZ,
      plainTime: Temporal.PlainTime.from(clock),
    })
    .toInstant();
}

/** The club-local clock time of an instant, e.g. "07:00". */
function clock(instant: Temporal.Instant): string {
  return instant
    .toZonedDateTimeISO(TZ)
    .toPlainTime()
    .toString({ smallestUnit: "minute" });
}

function day(overrides: Partial<RiversideDay> = {}): RiversideDay {
  return {
    date: THURSDAY,
    timeZone: TZ,
    hours: { thursday: { open: "07:00", close: "22:00" } },
    courts: [{ courtNumber: 1, lines: ["tennis", "pickleball"] }],
    activities: [{ code: "TN", length: 60, sport: "tennis" }],
    reservations: [],
    ...overrides,
  };
}

function reservation(
  start: string,
  minutes: number,
  status: "active" | "cancelled" = "active",
) {
  const s = local(start);
  return { courtNumber: 1, start: s, end: s.add({ minutes }), status };
}

const startsOf = (d: RiversideDay, sport: Sport = "tennis", now = EARLY) =>
  computeOpenSlots(d, sport, now).map((slot) => clock(slot.start));

describe("computeOpenSlots", () => {
  it("starts the first slot at opening time", () => {
    expect(startsOf(day())[0]).toBe("07:00");
  });

  it("ends the last slot exactly at closing time", () => {
    const slots = computeOpenSlots(day(), "tennis", EARLY);
    expect(clock(slots.at(-1)!.end)).toBe("22:00");
  });

  it("offers a start every 15 minutes from opening until the activity no longer fits", () => {
    // 07:00 to 21:00 inclusive, every 15 minutes: 14 hours × 4 + 1.
    expect(startsOf(day())).toHaveLength(57);
  });

  it("gives each slot the activity's length", () => {
    const [slot] = computeOpenSlots(day(), "tennis", EARLY);
    expect(slot.start.until(slot.end).total("minutes")).toBe(60);
  });

  it("leaves out every start that would overlap an active reservation", () => {
    const starts = startsOf(day({ reservations: [reservation("08:30", 60)] }));
    for (const blocked of ["07:45", "08:00", "08:30", "09:00", "09:15"]) {
      expect(starts).not.toContain(blocked);
    }
  });

  it("allows a slot ending exactly when a reservation starts", () => {
    expect(
      startsOf(day({ reservations: [reservation("08:30", 60)] })),
    ).toContain("07:30");
  });

  it("allows a slot starting exactly when a reservation ends", () => {
    expect(
      startsOf(day({ reservations: [reservation("08:30", 60)] })),
    ).toContain("09:30");
  });

  it("ignores cancelled reservations", () => {
    expect(
      startsOf(day({ reservations: [reservation("08:30", 60, "cancelled")] })),
    ).toContain("08:30");
  });

  it("blocks pickleball on a court that has a tennis reservation", () => {
    const d = day({
      activities: [{ code: "PB", length: 45, sport: "pickleball" }],
      reservations: [reservation("10:00", 60)],
    });
    expect(startsOf(d, "pickleball")).not.toContain("10:30");
  });

  it("only blocks the court the reservation is on", () => {
    const d = day({
      courts: [
        { courtNumber: 1, lines: ["tennis", "pickleball"] },
        { courtNumber: 2, lines: ["tennis", "pickleball"] },
      ],
      reservations: [reservation("08:00", 60)],
    });
    const at8 = computeOpenSlots(d, "tennis", EARLY).filter(
      (s) => clock(s.start) === "08:00",
    );
    expect(at8.map((s) => s.courtId)).toEqual(["2"]);
  });

  it("returns nothing on a day with no opening hours", () => {
    expect(
      computeOpenSlots(
        day({ hours: { monday: { open: "07:00", close: "22:00" } } }),
        "tennis",
        EARLY,
      ),
    ).toEqual([]);
  });

  it("leaves out slots starting at or before now", () => {
    const starts = startsOf(day(), "tennis", local("09:00"));
    expect(starts[0]).toBe("09:15");
  });

  it("skips courts not lined for the sport", () => {
    const d = day({
      courts: [{ courtNumber: 1, lines: ["tennis"] }],
      activities: [{ code: "PB", length: 45, sport: "pickleball" }],
    });
    expect(computeOpenSlots(d, "pickleball", EARLY)).toEqual([]);
  });

  it("returns one row per activity length for the same start", () => {
    const d = day({
      activities: [
        { code: "PB", length: 45, sport: "pickleball" },
        { code: "PB90", length: 90, sport: "pickleball" },
      ],
    });
    const at7 = computeOpenSlots(d, "pickleball", EARLY).filter(
      (s) => clock(s.start) === "07:00",
    );
    expect(at7.map((s) => s.activity)).toEqual(["PB", "PB90"]);
  });

  it("marks a court lined for two sports as shared", () => {
    expect(computeOpenSlots(day(), "tennis", EARLY)[0].sharedCourt).toBe(true);
  });

  it("marks a court lined for one sport as not shared", () => {
    const d = day({ courts: [{ courtNumber: 1, lines: ["tennis"] }] });
    expect(computeOpenSlots(d, "tennis", EARLY)[0].sharedCourt).toBe(false);
  });

  it("rounds an off-grid opening time up to the next 15-minute mark", () => {
    expect(
      startsOf(
        day({ hours: { thursday: { open: "07:10", close: "22:00" } } }),
      )[0],
    ).toBe("07:15");
  });

  it("uses the club's UTC offset after daylight saving starts", () => {
    // Sunday 2026-03-08: Denver moves from UTC-7 to UTC-6 at 02:00.
    const sunday = Temporal.PlainDate.from("2026-03-08");
    const d = day({
      date: sunday,
      hours: { sunday: { open: "08:00", close: "20:00" } },
    });
    const [first] = computeOpenSlots(
      d,
      "tennis",
      Temporal.Instant.from("2026-03-01T00:00:00Z"),
    );
    expect(first.start.toString()).toBe("2026-03-08T14:00:00Z");
  });

  it("uses the club's UTC offset after daylight saving ends", () => {
    // Sunday 2026-11-01: Denver moves from UTC-6 back to UTC-7 at 02:00.
    const sunday = Temporal.PlainDate.from("2026-11-01");
    const d = day({
      date: sunday,
      hours: { sunday: { open: "08:00", close: "20:00" } },
    });
    const [first] = computeOpenSlots(
      d,
      "tennis",
      Temporal.Instant.from("2026-10-01T00:00:00Z"),
    );
    expect(first.start.toString()).toBe("2026-11-01T15:00:00Z");
  });
});

describe("computeOpenSlots properties", () => {
  // Random active and cancelled reservations across two shared courts.
  const reservations = fc.array(
    fc.record({
      courtNumber: fc.constantFrom(1, 2),
      startMinute: fc.integer({ min: 0, max: 15 * 60 }), // minutes after 07:00
      length: fc.constantFrom(45, 60, 90),
      status: fc.constantFrom("active" as const, "cancelled" as const),
    }),
    { maxLength: 12 },
  );
  const nowMinute = fc.integer({ min: -60, max: 16 * 60 });

  const build = (
    rs: {
      courtNumber: number;
      startMinute: number;
      length: number;
      status: "active" | "cancelled";
    }[],
  ) =>
    day({
      courts: [
        { courtNumber: 1, lines: ["tennis", "pickleball"] },
        { courtNumber: 2, lines: ["tennis", "pickleball"] },
      ],
      activities: [
        { code: "TN", length: 60, sport: "tennis" },
        { code: "PB", length: 45, sport: "pickleball" },
        { code: "PB90", length: 90, sport: "pickleball" },
      ],
      reservations: rs.map((r) => {
        const start = local("07:00").add({ minutes: r.startMinute });
        return {
          courtNumber: r.courtNumber,
          start,
          end: start.add({ minutes: r.length }),
          status: r.status,
        };
      }),
    });

  it("never offers a slot overlapping an active reservation on its court", () => {
    fc.assert(
      fc.property(
        reservations,
        fc.constantFrom<Sport>("tennis", "pickleball"),
        (rs, sport) => {
          const d = build(rs);
          for (const slot of computeOpenSlots(d, sport, EARLY)) {
            const clash = d.reservations.some(
              (r) =>
                r.status === "active" &&
                String(r.courtNumber) === slot.courtId &&
                Temporal.Instant.compare(slot.start, r.end) < 0 &&
                Temporal.Instant.compare(r.start, slot.end) < 0,
            );
            expect(clash).toBe(false);
          }
        },
      ),
    );
  });

  it("only offers starts on 15-minute marks in club time", () => {
    fc.assert(
      fc.property(reservations, (rs) => {
        for (const slot of computeOpenSlots(build(rs), "pickleball", EARLY)) {
          expect(slot.start.toZonedDateTimeISO(TZ).minute % 15).toBe(0);
        }
      }),
    );
  });

  it("never offers a slot ending after closing", () => {
    fc.assert(
      fc.property(reservations, (rs) => {
        for (const slot of computeOpenSlots(build(rs), "pickleball", EARLY)) {
          expect(
            Temporal.Instant.compare(slot.end, local("22:00")),
          ).toBeLessThanOrEqual(0);
        }
      }),
    );
  });

  it("never offers a slot starting at or before now", () => {
    fc.assert(
      fc.property(reservations, nowMinute, (rs, minute) => {
        const now = local("07:00").add({ minutes: minute });
        for (const slot of computeOpenSlots(build(rs), "tennis", now)) {
          expect(Temporal.Instant.compare(slot.start, now)).toBe(1);
        }
      }),
    );
  });
});
