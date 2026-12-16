import { Temporal } from "temporal-polyfill";
import { describe, expect, it } from "vitest";

import { describeBookQuery, parseBookQuery } from "./book-query";

const DENVER = "America/Denver";
// 10:00 AM in Denver on Wednesday, December 16, 2026 (UTC-7).
const NOW = Temporal.Instant.from("2026-12-16T17:00:00Z");

function parse(params: Parameters<typeof parseBookQuery>[0]) {
  return parseBookQuery(params, NOW, DENVER);
}

const TOMORROW_9 = "2026-12-17T16:00:00Z";
const TOMORROW_10 = "2026-12-17T17:00:00Z";

describe("parseBookQuery", () => {
  it("reads the sport, start and end of a valid link", () => {
    const result = parse({
      sport: "pickleball",
      start: TOMORROW_9,
      end: TOMORROW_10,
    });

    expect(result).toEqual({
      kind: "ok",
      query: {
        sport: "pickleball",
        start: Temporal.Instant.from(TOMORROW_9),
        end: Temporal.Instant.from(TOMORROW_10),
      },
    });
  });

  it("uses the first value when a param is repeated", () => {
    const result = parse({
      sport: ["tennis", "pickleball"],
      start: [TOMORROW_9, TOMORROW_10],
      end: TOMORROW_10,
    });

    expect(result.kind === "ok" && result.query.sport).toBe("tennis");
  });

  it("accepts an instant written with a UTC offset", () => {
    const result = parse({
      sport: "tennis",
      start: "2026-12-17T09:00:00-07:00",
      end: "2026-12-17T10:00:00-07:00",
    });

    expect(result.kind === "ok" && result.query.start.toString()).toBe(
      TOMORROW_9,
    );
  });

  it.each([
    ["no sport", { start: TOMORROW_9, end: TOMORROW_10 }],
    [
      "an unknown sport",
      { sport: "squash", start: TOMORROW_9, end: TOMORROW_10 },
    ],
    [
      "a capitalised sport",
      { sport: "Tennis", start: TOMORROW_9, end: TOMORROW_10 },
    ],
    ["no start", { sport: "tennis", end: TOMORROW_10 }],
    ["no end", { sport: "tennis", start: TOMORROW_9 }],
    ["an empty start", { sport: "tennis", start: "", end: TOMORROW_10 }],
    [
      "a date without a time",
      { sport: "tennis", start: "2026-12-17", end: TOMORROW_10 },
    ],
    [
      "a time without an offset",
      { sport: "tennis", start: "2026-12-17T09:00:00", end: TOMORROW_10 },
    ],
    [
      "an impossible date",
      { sport: "tennis", start: "2026-02-30T16:00:00Z", end: TOMORROW_10 },
    ],
    [
      "script in the start",
      { sport: "tennis", start: "<script>", end: TOMORROW_10 },
    ],
    [
      "a very long start",
      {
        sport: "tennis",
        start: `${TOMORROW_9}${"0".repeat(10_000)}`,
        end: TOMORROW_10,
      },
    ],
  ])("refuses a link with %s", (_case, params) => {
    expect(parse(params)).toEqual({ kind: "invalid" });
  });

  it("refuses a start that isn't on a whole minute", () => {
    expect(
      parse({
        sport: "tennis",
        start: "2026-12-17T16:00:30Z",
        end: TOMORROW_10,
      }),
    ).toEqual({ kind: "invalid" });
  });

  it("refuses an end before the start", () => {
    expect(
      parse({ sport: "tennis", start: TOMORROW_10, end: TOMORROW_9 }),
    ).toEqual({ kind: "invalid" });
  });

  it("refuses an end equal to the start", () => {
    expect(
      parse({ sport: "tennis", start: TOMORROW_9, end: TOMORROW_9 }),
    ).toEqual({ kind: "invalid" });
  });

  it("accepts a 4-hour booking", () => {
    const result = parse({
      sport: "tennis",
      start: TOMORROW_9,
      end: "2026-12-17T20:00:00Z",
    });

    expect(result.kind).toBe("ok");
  });

  it("refuses a booking a minute longer than 4 hours", () => {
    expect(
      parse({
        sport: "tennis",
        start: TOMORROW_9,
        end: "2026-12-17T20:01:00Z",
      }),
    ).toEqual({ kind: "invalid" });
  });

  it("says the time is past when it started an hour ago", () => {
    expect(
      parse({
        sport: "tennis",
        start: "2026-12-16T16:00:00Z",
        end: "2026-12-16T17:00:00Z",
      }),
    ).toEqual({ kind: "past" });
  });

  it("says the time is past when it starts right now", () => {
    expect(
      parse({
        sport: "tennis",
        start: NOW.toString(),
        end: "2026-12-16T18:00:00Z",
      }),
    ).toEqual({ kind: "past" });
  });

  it("accepts a time starting a minute from now", () => {
    const result = parse({
      sport: "tennis",
      start: "2026-12-16T17:01:00Z",
      end: "2026-12-16T18:01:00Z",
    });

    expect(result.kind).toBe("ok");
  });

  it("accepts the last bookable day in the club's zone", () => {
    // December 29, 11 PM in Denver is already December 30 in UTC.
    const result = parse({
      sport: "tennis",
      start: "2026-12-30T06:00:00Z",
      end: "2026-12-30T06:30:00Z",
    });

    expect(result.kind).toBe("ok");
  });

  it("refuses the day after the last bookable day", () => {
    expect(
      parse({
        sport: "tennis",
        start: "2026-12-30T16:00:00Z",
        end: "2026-12-30T17:00:00Z",
      }),
    ).toEqual({ kind: "invalid" });
  });
});

describe("describeBookQuery", () => {
  it("labels the date and time range in the club's zone", () => {
    const labels = describeBookQuery(
      {
        sport: "tennis",
        start: Temporal.Instant.from(TOMORROW_9),
        end: Temporal.Instant.from("2026-12-17T17:30:00Z"),
      },
      DENVER,
    );

    expect(labels).toEqual({
      dateLabel: "Thursday, December 17",
      timeLabel: "9:00–10:30\u202fAM",
    });
  });

  it("uses the club's date when the UTC date is already the next day", () => {
    const labels = describeBookQuery(
      {
        sport: "tennis",
        start: Temporal.Instant.from("2026-12-18T04:00:00Z"),
        end: Temporal.Instant.from("2026-12-18T05:00:00Z"),
      },
      DENVER,
    );

    expect(labels).toEqual({
      dateLabel: "Thursday, December 17",
      timeLabel: "9:00–10:00\u202fPM",
    });
  });
});
