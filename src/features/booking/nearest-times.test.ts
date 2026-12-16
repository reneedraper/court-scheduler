import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";

import type { MergedSlot } from "@/features/availability/merge";

import { nearestTimes } from "./nearest-times";

const TZ = "America/Denver";
const THURSDAY = Temporal.PlainDate.from("2026-12-17");

function local(clock: string): Temporal.Instant {
  return THURSDAY.toZonedDateTime({
    timeZone: TZ,
    plainTime: Temporal.PlainTime.from(clock),
  }).toInstant();
}

function row(
  start: string,
  minutes = 60,
  sport: MergedSlot["sport"] = "tennis",
): MergedSlot {
  const s = local(start);
  return {
    sport,
    start: s,
    end: s.add({ minutes }),
    lengthMinutes: minutes,
    candidates: [
      {
        clubId: "northside",
        courtId: "1",
        courtName: "Court 1",
        sharedCourt: false,
        activity: "TN",
      },
    ],
  };
}

function clock(slot: MergedSlot): string {
  return slot.start
    .toZonedDateTimeISO(TZ)
    .toPlainTime()
    .toString({ smallestUnit: "minute" });
}

const MISSED = row("12:00");

describe("nearestTimes", () => {
  it("returns the closest times in time order", () => {
    const slots = ["08:00", "11:00", "12:00", "13:30", "17:00"].map((t) =>
      row(t),
    );

    expect(nearestTimes(slots, MISSED, 2).map(clock)).toEqual([
      "11:00",
      "13:30",
    ]);
  });

  it("leaves out the missed time itself", () => {
    expect(nearestTimes([row("12:00")], MISSED)).toEqual([]);
  });

  it("leaves out other lengths", () => {
    expect(nearestTimes([row("11:00", 90)], MISSED)).toEqual([]);
  });

  it("leaves out other sports", () => {
    expect(nearestTimes([row("11:00", 60, "pickleball")], MISSED)).toEqual([]);
  });

  it("prefers the earlier time when two are equally close", () => {
    expect(
      nearestTimes([row("13:00"), row("11:00")], MISSED, 1).map(clock),
    ).toEqual(["11:00"]);
  });

  it("returns at most four by default", () => {
    const slots = ["08:00", "09:00", "10:00", "11:00", "13:00", "14:00"].map(
      (t) => row(t),
    );

    expect(nearestTimes(slots, MISSED).map(clock)).toEqual([
      "10:00",
      "11:00",
      "13:00",
      "14:00",
    ]);
  });

  it("returns nothing for a limit of 0", () => {
    expect(nearestTimes([row("11:00")], MISSED, 0)).toEqual([]);
  });

  it("returns nothing for an empty list", () => {
    expect(nearestTimes([], MISSED)).toEqual([]);
  });
});
