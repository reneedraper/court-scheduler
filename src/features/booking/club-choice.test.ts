import fc from "fast-check";
import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";

import type { OpenSlot } from "@/clubs/adapter";
import type { SlotCandidate } from "@/features/availability/merge";

import { rankCandidates, unusableGapMinutes } from "./club-choice";

const TZ = "America/Denver";
const THURSDAY = Temporal.PlainDate.from("2026-12-17");

function local(clock: string): Temporal.Instant {
  return THURSDAY.toZonedDateTime({
    timeZone: TZ,
    plainTime: Temporal.PlainTime.from(clock),
  }).toInstant();
}

function slot(courtId: string, start: string, minutes = 60): OpenSlot {
  const s = local(start);
  return {
    courtId,
    courtName: `Court ${courtId}`,
    sharedCourt: false,
    sport: "tennis",
    activity: "TN",
    start: s,
    end: s.add({ minutes }),
  };
}

/** Hour-long slots every 15 minutes, from `from` until the last that ends by `to`. */
function openStretch(courtId: string, from: string, to: string): OpenSlot[] {
  const slots: OpenSlot[] = [];
  for (
    let s = local(from);
    Temporal.Instant.compare(s.add({ minutes: 60 }), local(to)) <= 0;
    s = s.add({ minutes: 15 })
  ) {
    slots.push({
      ...slot(courtId, "00:00"),
      start: s,
      end: s.add({ minutes: 60 }),
    });
  }
  return slots;
}

function candidate(overrides: Partial<SlotCandidate> = {}): SlotCandidate {
  return {
    clubId: "northside",
    courtId: "1",
    courtName: "Court 1",
    sharedCourt: false,
    activity: "TN",
    ...overrides,
  };
}

const NINE = local("09:00");
const TEN = local("10:00");

function rank(
  candidates: SlotCandidate[],
  options: {
    members?: string[];
    slots?: Record<string, OpenSlot[]>;
  } = {},
) {
  return rankCandidates(candidates, {
    start: NINE,
    end: TEN,
    memberClubIds: new Set(options.members ?? []),
    slotsByClub: new Map(Object.entries(options.slots ?? {})),
  }).map((c) => `${c.clubId}/${c.courtId}`);
}

describe("rankCandidates", () => {
  it("puts a club where the person is a member first", () => {
    expect(
      rank(
        [
          candidate({ clubId: "northside" }),
          candidate({ clubId: "riverside" }),
        ],
        { members: ["riverside"] },
      ),
    ).toEqual(["riverside/1", "northside/1"]);
  });

  it("puts single-sport courts before shared ones", () => {
    expect(
      rank([
        candidate({ courtId: "1", sharedCourt: true }),
        candidate({ courtId: "2" }),
      ]),
    ).toEqual(["northside/2", "northside/1"]);
  });

  it("ranks membership above a single-sport court", () => {
    expect(
      rank(
        [
          candidate({ clubId: "northside" }),
          candidate({ clubId: "riverside", sharedCourt: true }),
        ],
        { members: ["riverside"] },
      ),
    ).toEqual(["riverside/1", "northside/1"]);
  });

  it("prefers the court that leaves no unbookable sliver", () => {
    expect(
      rank([candidate({ courtId: "1" }), candidate({ courtId: "2" })], {
        slots: {
          // Court 1 is free 8:30–11:00: booking 9–10 strands 30 minutes.
          // Court 2 is free 9:00–11:00: nothing stranded.
          northside: [
            ...openStretch("1", "08:30", "11:00"),
            ...openStretch("2", "09:00", "11:00"),
          ],
        },
      }),
    ).toEqual(["northside/2", "northside/1"]);
  });

  it("falls back to club id, then court id, for a stable order", () => {
    expect(
      rank([
        candidate({ clubId: "riverside", courtId: "1" }),
        candidate({ clubId: "northside", courtId: "B" }),
        candidate({ clubId: "northside", courtId: "A" }),
      ]),
    ).toEqual(["northside/A", "northside/B", "riverside/1"]);
  });

  it("returns an empty list for no candidates", () => {
    expect(rank([])).toEqual([]);
  });

  it("gives the same order whatever order the candidates arrive in", () => {
    const all = [
      candidate({ clubId: "riverside", courtId: "3", sharedCourt: true }),
      candidate({ clubId: "riverside", courtId: "1" }),
      candidate({ clubId: "northside", courtId: "A-T2" }),
      candidate({ clubId: "northside", courtId: "A-T1" }),
    ];
    fc.assert(
      fc.property(fc.shuffledSubarray(all, { minLength: 4 }), (shuffled) => {
        expect(rank(shuffled)).toEqual(rank(all));
      }),
    );
  });
});

describe("unusableGapMinutes", () => {
  it("is 0 when the booking fills a stretch exactly", () => {
    expect(
      unusableGapMinutes(NINE, TEN, openStretch("1", "09:00", "10:00")),
    ).toBe(0);
  });

  it("counts a 30-minute piece before the booking when slots are an hour", () => {
    expect(
      unusableGapMinutes(NINE, TEN, openStretch("1", "08:30", "10:00")),
    ).toBe(30);
  });

  it("counts pieces on both sides", () => {
    expect(
      unusableGapMinutes(NINE, TEN, openStretch("1", "08:45", "10:15")),
    ).toBe(30);
  });

  it("ignores a piece long enough to book", () => {
    expect(
      unusableGapMinutes(NINE, TEN, openStretch("1", "09:00", "11:00")),
    ).toBe(0);
  });

  it("is 0 when the court has no open slots", () => {
    expect(unusableGapMinutes(NINE, TEN, [])).toBe(0);
  });

  it("is 0 when no stretch covers the booking", () => {
    expect(
      unusableGapMinutes(NINE, TEN, openStretch("1", "13:00", "15:00")),
    ).toBe(0);
  });

  it("uses the stretch around the booking, not an earlier one", () => {
    expect(
      unusableGapMinutes(NINE, TEN, [
        ...openStretch("1", "06:00", "07:00"),
        ...openStretch("1", "08:30", "10:00"),
      ]),
    ).toBe(30);
  });

  it("is never more than the stretch minus the booking", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 8 }),
        fc.integer({ min: 0, max: 8 }),
        (quartersBefore, quartersAfter) => {
          const from = NINE.subtract({ minutes: quartersBefore * 15 });
          const to = TEN.add({ minutes: quartersAfter * 15 });
          const slots: OpenSlot[] = [];
          for (
            let s = from;
            Temporal.Instant.compare(s.add({ minutes: 60 }), to) <= 0;
            s = s.add({ minutes: 15 })
          ) {
            slots.push({
              ...slot("1", "00:00"),
              start: s,
              end: s.add({ minutes: 60 }),
            });
          }
          const gap = unusableGapMinutes(NINE, TEN, slots);
          expect(gap).toBeGreaterThanOrEqual(0);
          expect(gap).toBeLessThanOrEqual(
            (quartersBefore + quartersAfter) * 15,
          );
        },
      ),
    );
  });
});
