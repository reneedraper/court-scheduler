import fc from "fast-check";
import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";

import type { OpenSlot, Sport } from "@/clubs/adapter";
import {
  chooseLength,
  groupByPartOfDay,
  lengthsOf,
  mergeSlots,
  partOfDay,
  withLength,
  type MergedSlot,
} from "./merge";

const TZ = "America/Denver";
const THURSDAY = Temporal.PlainDate.from("2026-12-17");

/** A club-local time on THURSDAY as an instant. */
function local(clock: string): Temporal.Instant {
  return THURSDAY.toZonedDateTime({
    timeZone: TZ,
    plainTime: Temporal.PlainTime.from(clock),
  }).toInstant();
}

/** "07:00+60" style label for a merged row, in club-local time. */
function label(row: MergedSlot): string {
  const clock = row.start
    .toZonedDateTimeISO(TZ)
    .toPlainTime()
    .toString({ smallestUnit: "minute" });
  return `${clock}+${row.lengthMinutes}`;
}

function slot(
  start: string,
  minutes: number,
  overrides: Partial<OpenSlot> = {},
): OpenSlot {
  const s = local(start);
  return {
    courtId: "A-T1",
    courtName: "Tennis Court 1",
    sharedCourt: false,
    sport: "tennis",
    activity: "tennis",
    start: s,
    end: s.add({ minutes }),
    ...overrides,
  };
}

const riversideCourt = (n: number, activity = "TN"): Partial<OpenSlot> => ({
  courtId: String(n),
  courtName: `Court ${n}`,
  sharedCourt: true,
  activity,
});

describe("mergeSlots", () => {
  it("returns no rows when no club has slots", () => {
    expect(mergeSlots([])).toEqual([]);
  });

  it("returns no rows when every club answers with no slots", () => {
    expect(
      mergeSlots([
        { clubId: "northside", slots: [] },
        { clubId: "riverside", slots: [] },
      ]),
    ).toEqual([]);
  });

  it("merges the same time range from two clubs into one row", () => {
    const rows = mergeSlots([
      { clubId: "northside", slots: [slot("09:00", 60)] },
      { clubId: "riverside", slots: [slot("09:00", 60, riversideCourt(1))] },
    ]);

    expect(rows.map(label)).toEqual(["09:00+60"]);
  });

  it("keeps every club's court as a candidate on a merged row", () => {
    const [row] = mergeSlots([
      { clubId: "northside", slots: [slot("09:00", 60)] },
      { clubId: "riverside", slots: [slot("09:00", 60, riversideCourt(1))] },
    ]);

    expect(row.candidates).toEqual([
      {
        clubId: "northside",
        courtId: "A-T1",
        courtName: "Tennis Court 1",
        sharedCourt: false,
        activity: "tennis",
      },
      {
        clubId: "riverside",
        courtId: "1",
        courtName: "Court 1",
        sharedCourt: true,
        activity: "TN",
      },
    ]);
  });

  it("merges several courts at one club into one row", () => {
    const [row] = mergeSlots([
      {
        clubId: "riverside",
        slots: [
          slot("09:00", 60, riversideCourt(3)),
          slot("09:00", 60, riversideCourt(1)),
          slot("09:00", 60, riversideCourt(2)),
        ],
      },
    ]);

    expect(row.candidates.map((c) => c.courtId)).toEqual(["1", "2", "3"]);
  });

  it("keeps the same start with different lengths as separate rows", () => {
    const pickleball = { sport: "pickleball" as const };
    const rows = mergeSlots([
      {
        clubId: "riverside",
        slots: [
          slot("09:00", 90, { ...riversideCourt(1, "PB90"), ...pickleball }),
          slot("09:00", 45, { ...riversideCourt(1, "PB"), ...pickleball }),
        ],
      },
    ]);

    expect(rows.map(label)).toEqual(["09:00+45", "09:00+90"]);
  });

  it("keeps overlapping but different ranges as separate rows", () => {
    const rows = mergeSlots([
      { clubId: "northside", slots: [slot("09:00", 60)] },
      { clubId: "riverside", slots: [slot("09:15", 60, riversideCourt(1))] },
    ]);

    expect(rows.map(label)).toEqual(["09:00+60", "09:15+60"]);
  });

  it("keeps different sports at the same time as separate rows", () => {
    const rows = mergeSlots([
      {
        clubId: "riverside",
        slots: [
          slot("09:00", 60, riversideCourt(1)),
          slot("09:00", 60, { ...riversideCourt(1, "X"), sport: "pickleball" }),
        ],
      },
    ]);

    expect(rows.map((r) => r.sport)).toEqual(["pickleball", "tennis"]);
  });

  it("orders same-time rows by sport whichever club lists them first", () => {
    const tennis = slot("09:00", 60);
    const pickleball = slot("09:00", 60, { sport: "pickleball" });

    const rows = mergeSlots([
      { clubId: "northside", slots: [tennis] },
      { clubId: "riverside", slots: [pickleball] },
    ]);

    expect(rows.map((r) => r.sport)).toEqual(["pickleball", "tennis"]);
  });

  it("merges the same instant written with different UTC offsets", () => {
    const start = Temporal.Instant.from("2026-12-17T16:00:00Z");
    const sameStart = Temporal.Instant.from("2026-12-17T09:00:00-07:00");
    const rows = mergeSlots([
      {
        clubId: "northside",
        slots: [{ ...slot("09:00", 60), start, end: start.add({ hours: 1 }) }],
      },
      {
        clubId: "riverside",
        slots: [
          {
            ...slot("09:00", 60, riversideCourt(1)),
            start: sameStart,
            end: sameStart.add({ hours: 1 }),
          },
        ],
      },
    ]);

    expect(rows[0].candidates.map((c) => c.clubId)).toEqual([
      "northside",
      "riverside",
    ]);
  });

  it("lists a court once when a club returns the same slot twice", () => {
    const [row] = mergeSlots([
      { clubId: "northside", slots: [slot("09:00", 60), slot("09:00", 60)] },
    ]);

    expect(row.candidates.map((c) => c.courtId)).toEqual(["A-T1"]);
  });

  it("drops a slot that ends at its start", () => {
    expect(mergeSlots([{ clubId: "n", slots: [slot("09:00", 0)] }])).toEqual(
      [],
    );
  });

  it("drops a slot that ends before its start", () => {
    expect(mergeSlots([{ clubId: "n", slots: [slot("09:00", -60)] }])).toEqual(
      [],
    );
  });

  it("sorts rows by start time across clubs", () => {
    const rows = mergeSlots([
      { clubId: "riverside", slots: [slot("15:00", 60, riversideCourt(1))] },
      { clubId: "northside", slots: [slot("08:00", 60), slot("11:00", 60)] },
    ]);

    expect(rows.map(label)).toEqual(["08:00+60", "11:00+60", "15:00+60"]);
  });

  it("works out the length in minutes from start and end", () => {
    const [row] = mergeSlots([{ clubId: "n", slots: [slot("09:00", 90)] }]);

    expect(row.lengthMinutes).toBe(90);
  });

  it("keeps a row that runs past midnight", () => {
    const [row] = mergeSlots([{ clubId: "n", slots: [slot("23:30", 60)] }]);

    expect(row.end.toString()).toBe("2026-12-18T07:30:00Z");
  });
});

describe("mergeSlots properties", () => {
  const openSlot = fc
    .record({
      clubId: fc.constantFrom("northside", "riverside"),
      courtId: fc.constantFrom("1", "2", "A-T1"),
      sport: fc.constantFrom<Sport>("tennis", "pickleball"),
      startMinute: fc.integer({ min: 0, max: 15 * 4 }).map((n) => n * 15),
      length: fc.constantFrom(45, 60, 90),
    })
    .map((r) => ({
      clubId: r.clubId,
      slot: slot("07:00", r.length, {
        courtId: r.courtId,
        sport: r.sport,
        start: local("07:00").add({ minutes: r.startMinute }),
        end: local("07:00").add({ minutes: r.startMinute + r.length }),
      }),
    }));
  const input = fc.array(openSlot, { maxLength: 40 }).map((entries) =>
    ["northside", "riverside"].map((clubId) => ({
      clubId,
      slots: entries.filter((e) => e.clubId === clubId).map((e) => e.slot),
    })),
  );
  const keyOf = (s: {
    sport: Sport;
    start: Temporal.Instant;
    end: Temporal.Instant;
  }) => `${s.sport}|${s.start}|${s.end}`;

  it("gives every distinct (sport, start, end) exactly one row", () => {
    fc.assert(
      fc.property(input, (clubs) => {
        const expected = new Set(clubs.flatMap((c) => c.slots.map(keyOf)));
        const rows = mergeSlots(clubs).map(keyOf);

        expect(rows.length).toBe(new Set(rows).size);
        expect(new Set(rows)).toEqual(expected);
      }),
    );
  });

  it("keeps every input court as a candidate on its row", () => {
    fc.assert(
      fc.property(input, (clubs) => {
        const rows = new Map(mergeSlots(clubs).map((r) => [keyOf(r), r]));
        for (const { clubId, slots } of clubs) {
          for (const s of slots) {
            const listed = rows
              .get(keyOf(s))
              ?.candidates.some(
                (c) => c.clubId === clubId && c.courtId === s.courtId,
              );
            expect(listed).toBe(true);
          }
        }
      }),
    );
  });

  it("returns the same rows whatever order the clubs answer in", () => {
    fc.assert(
      fc.property(input, (clubs) => {
        expect(mergeSlots([...clubs].reverse())).toEqual(mergeSlots(clubs));
      }),
    );
  });
});

describe("lengthsOf", () => {
  it("returns no lengths for an empty list", () => {
    expect(lengthsOf([])).toEqual([]);
  });

  it("lists each length once, shortest first", () => {
    const rows = mergeSlots([
      {
        clubId: "riverside",
        slots: [slot("09:00", 90), slot("09:15", 45), slot("09:30", 45)],
      },
    ]);

    expect(lengthsOf(rows)).toEqual([45, 90]);
  });
});

describe("chooseLength", () => {
  const rows = mergeSlots([
    { clubId: "riverside", slots: [slot("09:00", 90), slot("09:00", 45)] },
  ]);

  it("returns the requested length when the list has it", () => {
    expect(chooseLength(rows, 90)).toBe(90);
  });

  it("falls back to the shortest length when the request isn't offered", () => {
    expect(chooseLength(rows, 60)).toBe(45);
  });

  it("returns the shortest length when nothing is requested", () => {
    expect(chooseLength(rows)).toBe(45);
  });

  it("returns null for an empty list", () => {
    expect(chooseLength([], 45)).toBeNull();
  });
});

describe("withLength", () => {
  it("keeps only rows of the chosen length, in order", () => {
    const rows = mergeSlots([
      {
        clubId: "riverside",
        slots: [slot("10:00", 45), slot("09:00", 90), slot("09:00", 45)],
      },
    ]);

    expect(withLength(rows, 45).map(label)).toEqual(["09:00+45", "10:00+45"]);
  });

  it("returns no rows when no row has the length", () => {
    const rows = mergeSlots([{ clubId: "n", slots: [slot("09:00", 60)] }]);

    expect(withLength(rows, 45)).toEqual([]);
  });
});

describe("partOfDay", () => {
  it.each([
    ["00:00", "morning"],
    ["11:59", "morning"],
    ["12:00", "afternoon"],
    ["16:59", "afternoon"],
    ["17:00", "evening"],
    ["23:59", "evening"],
  ] as const)("calls a %s start %s", (clock, expected) => {
    expect(partOfDay(local(clock), TZ)).toBe(expected);
  });

  it("reads the clock in the given time zone, not UTC", () => {
    // 18:00 UTC is 11:00 in Denver in December.
    const start = Temporal.Instant.from("2026-12-17T18:00:00Z");

    expect(partOfDay(start, TZ)).toBe("morning");
  });

  it("uses daylight saving time in summer", () => {
    // 18:00 UTC is 12:00 in Denver in July (UTC-6).
    const start = Temporal.Instant.from("2026-07-15T18:00:00Z");

    expect(partOfDay(start, TZ)).toBe("afternoon");
  });
});

describe("groupByPartOfDay", () => {
  it("returns three empty groups in order for an empty list", () => {
    expect(groupByPartOfDay([], TZ)).toEqual([
      { partOfDay: "morning", slots: [] },
      { partOfDay: "afternoon", slots: [] },
      { partOfDay: "evening", slots: [] },
    ]);
  });

  it("puts each row in the group its start falls in", () => {
    const rows = mergeSlots([
      {
        clubId: "n",
        slots: [slot("08:00", 60), slot("13:00", 60), slot("19:00", 60)],
      },
    ]);

    const groups = groupByPartOfDay(rows, TZ);

    expect(groups.map((g) => g.slots.map(label))).toEqual([
      ["08:00+60"],
      ["13:00+60"],
      ["19:00+60"],
    ]);
  });

  it("groups a row by its start even when it ends in the next part", () => {
    const rows = mergeSlots([{ clubId: "n", slots: [slot("11:30", 60)] }]);

    const [morning] = groupByPartOfDay(rows, TZ);

    expect(morning.slots.map(label)).toEqual(["11:30+60"]);
  });
});
