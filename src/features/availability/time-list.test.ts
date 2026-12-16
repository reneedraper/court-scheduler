import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";

import type { MergedSlot } from "./merge";
import {
  BOOKABLE_DAYS,
  bookableDays,
  dayChoice,
  parseTimeListQuery,
  partOfDayChoices,
  partsOfDayAhead,
  timeChoiceGroups,
  timeListView,
} from "./time-list";
import { bookHref, timesHref } from "./time-list-links";

const TZ = "America/Denver";
const TODAY = Temporal.PlainDate.from("2026-12-16");
/** The day row() puts its times on. */
const THURSDAY = Temporal.PlainDate.from("2026-12-17");
/** ICU's narrow no-break space before AM/PM: keeps "AM" from wrapping alone. */
const NB = "\u202f";

/** A merged tennis row starting at a Denver clock time on Thursday. */
function row(clock: string, minutes: number): MergedSlot {
  const start = THURSDAY.toZonedDateTime({
    timeZone: TZ,
    plainTime: Temporal.PlainTime.from(clock),
  }).toInstant();
  return {
    sport: "tennis",
    start,
    end: start.add({ minutes }),
    lengthMinutes: minutes,
    candidates: [
      {
        clubId: "northside",
        courtId: "A-T1",
        courtName: "Tennis Court 1",
        sharedCourt: false,
        activity: "tennis",
      },
    ],
  };
}

describe("parseTimeListQuery", () => {
  it("defaults to today and tennis when the URL has no params", () => {
    expect(parseTimeListQuery({}, TODAY)).toEqual({
      date: TODAY,
      sport: "tennis",
    });
  });

  it("reads a bookable date, a sport and a length", () => {
    const query = parseTimeListQuery(
      { date: "2026-12-18", sport: "pickleball", length: "90" },
      TODAY,
    );

    expect([query.date.toString(), query.sport, query.length]).toEqual([
      "2026-12-18",
      "pickleball",
      90,
    ]);
  });

  it("uses the first value when a param is repeated", () => {
    const query = parseTimeListQuery(
      { sport: ["pickleball", "tennis"] },
      TODAY,
    );

    expect(query.sport).toBe("pickleball");
  });

  it.each([
    ["yesterday", "2026-12-15"],
    ["the day after the last bookable day", "2026-12-30"],
    ["a date that doesn't exist", "2026-02-30"],
    ["a month that doesn't exist", "2026-13-01"],
    ["a date with a time", "2026-12-17T10:00"],
    ["an empty string", ""],
    ["text", "tomorrow"],
  ])("falls back to today for %s", (_, date) => {
    expect(parseTimeListQuery({ date }, TODAY).date).toEqual(TODAY);
  });

  it("accepts the last bookable day", () => {
    const last = TODAY.add({ days: BOOKABLE_DAYS - 1 });

    expect(parseTimeListQuery({ date: last.toString() }, TODAY).date).toEqual(
      last,
    );
  });

  it("accepts a date across the year boundary", () => {
    const christmas = Temporal.PlainDate.from("2026-12-25");

    expect(
      parseTimeListQuery({ date: "2027-01-02" }, christmas).date.toString(),
    ).toBe("2027-01-02");
  });

  it.each(["squash", "", "Tennis", "<script>"])(
    "falls back to tennis for the sport %j",
    (sport) => {
      expect(parseTimeListQuery({ sport }, TODAY).sport).toBe("tennis");
    },
  );

  it.each(["0", "-45", "45.5", "abc", "", "1000", "1e2"])(
    "ignores the length %j",
    (length) => {
      expect(parseTimeListQuery({ length }, TODAY)).not.toHaveProperty(
        "length",
      );
    },
  );
});

describe("parseTimeListQuery part", () => {
  it.each(["morning", "afternoon", "evening"] as const)(
    "reads the time of day %s",
    (part) => {
      expect(parseTimeListQuery({ part }, TODAY).part).toBe(part);
    },
  );

  it.each(["night", "", "Morning", "any"])(
    "ignores the time of day %j",
    (part) => {
      expect(parseTimeListQuery({ part }, TODAY)).not.toHaveProperty("part");
    },
  );
});

describe("partsOfDayAhead", () => {
  /** An instant at a Denver clock time on Thursday 2026-12-17. */
  function denver(clock: string): Temporal.Instant {
    return THURSDAY.toZonedDateTime({
      timeZone: TZ,
      plainTime: Temporal.PlainTime.from(clock),
    }).toInstant();
  }

  it("offers every part on a later day", () => {
    expect(
      partsOfDayAhead(THURSDAY.add({ days: 1 }), denver("20:00"), TZ),
    ).toEqual(["morning", "afternoon", "evening"]);
  });

  it("offers every part early this morning", () => {
    expect(partsOfDayAhead(THURSDAY, denver("06:00"), TZ)).toEqual([
      "morning",
      "afternoon",
      "evening",
    ]);
  });

  it("keeps the morning a minute before noon", () => {
    expect(partsOfDayAhead(THURSDAY, denver("11:59"), TZ)).toEqual([
      "morning",
      "afternoon",
      "evening",
    ]);
  });

  it("drops the morning at noon", () => {
    expect(partsOfDayAhead(THURSDAY, denver("12:00"), TZ)).toEqual([
      "afternoon",
      "evening",
    ]);
  });

  it("leaves only the evening from 5 PM", () => {
    expect(partsOfDayAhead(THURSDAY, denver("17:00"), TZ)).toEqual(["evening"]);
  });

  it("uses the club's date, not UTC's, late in the evening", () => {
    // 02:00 UTC on Friday is still 7 PM Thursday in Denver.
    const now = Temporal.Instant.from("2026-12-18T02:00:00Z");

    expect(partsOfDayAhead(THURSDAY, now, TZ)).toEqual(["evening"]);
  });

  it("offers nothing for a day already gone", () => {
    expect(
      partsOfDayAhead(THURSDAY.subtract({ days: 1 }), denver("09:00"), TZ),
    ).toEqual([]);
  });
});

describe("partOfDayChoices", () => {
  const ALL = ["morning", "afternoon", "evening"] as const;

  it("counts the times that start in each part", () => {
    const slots = [
      row("08:00", 60),
      row("09:00", 60),
      row("13:00", 60),
      row("18:00", 60),
    ];

    expect(partOfDayChoices(slots, TZ, ALL)).toEqual([
      { value: "morning", label: "Morning", count: 2 },
      { value: "afternoon", label: "Afternoon", count: 1 },
      { value: "evening", label: "Evening", count: 1 },
    ]);
  });

  it("offers a booked-up part with a count of 0", () => {
    const slots = [row("08:00", 60), row("18:00", 60)];

    expect(
      partOfDayChoices(slots, TZ, ALL).find((c) => c.value === "afternoon"),
    ).toEqual({ value: "afternoon", label: "Afternoon", count: 0 });
  });

  it("leaves out parts of the day that are over", () => {
    const slots = [row("13:00", 60), row("18:00", 60)];

    expect(
      partOfDayChoices(slots, TZ, ["afternoon", "evening"]).map((c) => c.value),
    ).toEqual(["afternoon", "evening"]);
  });

  it("offers no filter when only one part of the day is left", () => {
    expect(partOfDayChoices([row("18:00", 60)], TZ, ["evening"])).toEqual([]);
  });

  it("offers no filter when there are no times", () => {
    expect(partOfDayChoices([], TZ, ALL)).toEqual([]);
  });

  it("counts a time starting at exactly 5 PM as evening", () => {
    const [, afternoon, evening] = partOfDayChoices(
      [row("17:00", 60)],
      TZ,
      ALL,
    );

    expect([afternoon!.count, evening!.count]).toEqual([0, 1]);
  });
});

describe("bookableDays", () => {
  it("starts today and runs for BOOKABLE_DAYS days", () => {
    const days = bookableDays(TODAY).map(String);

    expect([days.length, days[0], days.at(-1)]).toEqual([
      BOOKABLE_DAYS,
      "2026-12-16",
      "2026-12-29",
    ]);
  });
});

describe("dayChoice", () => {
  it("labels a date with its short weekday, day and full name", () => {
    expect(dayChoice(Temporal.PlainDate.from("2026-12-17"))).toEqual({
      value: "2026-12-17",
      weekday: "Thu",
      day: "17",
      fullLabel: "Thursday, December 17",
    });
  });
});

describe("timeChoiceGroups", () => {
  it("labels each time in the club's time zone with no spaces around the dash", () => {
    const [morning] = timeChoiceGroups([row("09:00", 90)], TZ);

    expect(morning!.slots[0]).toMatchObject({
      label: `9:00–10:30${NB}AM`,
      startLabel: `9:00${NB}AM`,
      durationMinutes: 90,
    });
  });

  it("names both halves of a time that crosses noon", () => {
    const [morning] = timeChoiceGroups([row("11:30", 60)], TZ);

    expect(morning!.slots[0]!.label).toBe(`11:30${NB}AM–12:30${NB}PM`);
  });

  it("leaves out parts of the day with no times", () => {
    const groups = timeChoiceGroups([row("08:00", 60), row("18:00", 60)], TZ);

    expect(groups.map((g) => g.label)).toEqual(["Morning", "Evening"]);
  });

  it("returns no groups when there are no times", () => {
    expect(timeChoiceGroups([], TZ)).toEqual([]);
  });

  it("gives two lengths at the same start different ids", () => {
    const [morning] = timeChoiceGroups(
      [row("09:00", 45), row("09:00", 90)],
      TZ,
    );
    const [short, long] = morning!.slots;

    expect(short!.id).not.toBe(long!.id);
  });

  it("carries each time's start and end as UTC instants", () => {
    const [morning] = timeChoiceGroups([row("09:00", 60)], TZ);

    expect(morning!.slots[0]).toMatchObject({
      start: "2026-12-17T16:00:00Z",
      end: "2026-12-17T17:00:00Z",
    });
  });
});

describe("timeListView", () => {
  /** 6 AM Wednesday in Denver: every part of Thursday is still ahead. */
  const NOW = TODAY.toZonedDateTime({
    timeZone: TZ,
    plainTime: Temporal.PlainTime.from("06:00"),
  }).toInstant();
  const slots = [row("09:00", 45), row("09:00", 90), row("18:00", 45)];

  function startsOf(view: ReturnType<typeof timeListView>): string[] {
    return view.groups.flatMap((g) => g.slots.map((slot) => slot.startLabel));
  }

  it("shows the shortest length when none is asked for", () => {
    const view = timeListView(slots, { date: THURSDAY }, NOW, TZ);

    expect(view.length).toBe(45);
  });

  it("shows only the times of the length asked for", () => {
    const view = timeListView(slots, { date: THURSDAY, length: 90 }, NOW, TZ);

    expect(startsOf(view)).toEqual([`9:00${NB}AM`]);
  });

  it("falls back to the shortest length when the asked one isn't there", () => {
    const view = timeListView(slots, { date: THURSDAY, length: 60 }, NOW, TZ);

    expect(view.length).toBe(45);
  });

  it("lists every length the day has", () => {
    expect(timeListView(slots, { date: THURSDAY }, NOW, TZ).lengths).toEqual([
      45, 90,
    ]);
  });

  it("counts the shown length's times in the time-of-day choices", () => {
    const view = timeListView(slots, { date: THURSDAY }, NOW, TZ);

    expect(view.partChoices.map((c) => [c.value, c.count])).toEqual([
      ["morning", 1],
      ["afternoon", 0],
      ["evening", 1],
    ]);
  });

  it("offers the bookable days from today in the club's zone", () => {
    const view = timeListView(slots, { date: THURSDAY }, NOW, TZ);

    expect([view.days[0]?.value, view.days.length]).toEqual([
      "2026-12-16",
      BOOKABLE_DAYS,
    ]);
  });

  it("has no length and no times when the day has no slots", () => {
    const view = timeListView([], { date: THURSDAY }, NOW, TZ);

    expect([view.length, view.groups]).toEqual([undefined, []]);
  });
});

describe("bookHref", () => {
  it("links to the booking step with the sport and exact times", () => {
    expect(
      bookHref("tennis", {
        start: "2026-12-17T16:00:00Z",
        end: "2026-12-17T17:00:00Z",
      }),
    ).toBe(
      "/book?sport=tennis&start=2026-12-17T16%3A00%3A00Z&end=2026-12-17T17%3A00%3A00Z",
    );
  });
});

describe("timesHref", () => {
  it("leaves the length out when none is chosen", () => {
    expect(timesHref({ date: "2026-12-17", sport: "tennis" })).toBe(
      "/times?date=2026-12-17&sport=tennis",
    );
  });

  it("includes the time of day when one is chosen", () => {
    expect(
      timesHref({ date: "2026-12-17", sport: "tennis", part: "evening" }),
    ).toBe("/times?date=2026-12-17&sport=tennis&part=evening");
  });

  it("includes the length when one is chosen", () => {
    expect(
      timesHref({ date: "2026-12-17", sport: "pickleball", length: 90 }),
    ).toBe("/times?date=2026-12-17&sport=pickleball&length=90");
  });
});
