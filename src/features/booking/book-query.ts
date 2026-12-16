// Pure: reads the booking link the time list's Book button makes
// (/book?sport=tennis&start=…&end=…). No I/O and no clock: callers pass
// "now". The link can be stale, shared or hand-edited, so anything odd is
// refused here, and booking re-checks the time with the clubs anyway.
import { Temporal } from "temporal-polyfill";

import { parseSport, type Sport } from "@/clubs/adapter";
import {
  BOOKABLE_DAYS,
  longDate,
  timeRangeLabel,
} from "@/features/availability/time-list";

/** Longer than any club offers (Northside's longest is 2 hours). */
const MAX_LENGTH_MINUTES = 240;

type Param = string | string[] | undefined;

export interface BookQuery {
  sport: Sport;
  start: Temporal.Instant;
  end: Temporal.Instant;
}

export type BookQueryResult =
  | { kind: "ok"; query: BookQuery }
  /** The link is broken: a missing or unknown sport, or a bad time. */
  | { kind: "invalid" }
  /** The time has already started. */
  | { kind: "past" };

/**
 * Checks ?sport=&start=&end=. Start and end must be ISO instants on whole
 * minutes, with the end after the start and at most 4 hours later, on one
 * of the bookable days in the club's zone.
 */
export function parseBookQuery(
  params: { sport?: Param; start?: Param; end?: Param },
  now: Temporal.Instant,
  timeZone: string,
): BookQueryResult {
  const sport = parseSport(single(params.sport) ?? "");
  const start = parseInstant(single(params.start));
  const end = parseInstant(single(params.end));
  if (!sport || !start || !end) return { kind: "invalid" };

  const minutes = start.until(end).total("minutes");
  if (minutes <= 0 || minutes > MAX_LENGTH_MINUTES) return { kind: "invalid" };
  if (Temporal.Instant.compare(start, now) <= 0) return { kind: "past" };

  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const day = start.toZonedDateTimeISO(timeZone).toPlainDate();
  const lastDay = today.add({ days: BOOKABLE_DAYS - 1 });
  if (Temporal.PlainDate.compare(day, lastDay) > 0) return { kind: "invalid" };

  return { kind: "ok", query: { sport, start, end } };
}

/** "Thursday, December 17" and "9:00–10:00 AM", in the club's zone. */
export function describeBookQuery(
  query: BookQuery,
  timeZone: string,
): { dateLabel: string; timeLabel: string } {
  const day = query.start.toZonedDateTimeISO(timeZone).toPlainDate();
  return {
    dateLabel: longDate(day),
    timeLabel: timeRangeLabel(query.start, query.end, timeZone),
  };
}

function single(param: Param): string | undefined {
  return Array.isArray(param) ? param[0] : param;
}

/** An instant on a whole minute ("2026-12-17T16:00:00Z"), or null. */
function parseInstant(value: string | undefined): Temporal.Instant | null {
  if (!value || value.length > 40) return null;
  let instant: Temporal.Instant;
  try {
    instant = Temporal.Instant.from(value);
  } catch {
    return null;
  }
  return instant.epochMilliseconds % 60_000 === 0 ? instant : null;
}
