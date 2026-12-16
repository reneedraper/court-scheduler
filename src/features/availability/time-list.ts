// Pure: turns the URL and the merged slots into what the time list page
// shows. No I/O and no clock: callers pass "today".
import { Temporal } from "temporal-polyfill";

import { SPORTS, type Sport } from "@/clubs/adapter";

import {
  chooseLength,
  groupByPartOfDay,
  lengthsOf,
  withLength,
  PARTS_OF_DAY,
  partOfDay,
  type MergedSlot,
  type PartOfDay,
} from "./merge";

/** How many days the day picker offers, today included. */
export const BOOKABLE_DAYS = 14;

const LOCALE = "en-US";

/** A search param as Next hands it over. */
type Param = string | string[] | undefined;

export interface TimeListQuery {
  date: Temporal.PlainDate;
  sport: Sport;
  /** The length asked for, if any; the page checks it against the list. */
  length?: number;
  /** The time of day asked for, if any; the list checks it against its choices. */
  part?: PartOfDay;
}

/**
 * Reads ?date=YYYY-MM-DD&sport=tennis&length=45&part=evening. Anything
 * missing, invalid or outside the bookable days falls back (today, tennis,
 * no length, any time of day), so a
 * stale or hand-edited link still shows a list rather than an error.
 */
export function parseTimeListQuery(
  params: { date?: Param; sport?: Param; length?: Param; part?: Param },
  today: Temporal.PlainDate,
): TimeListQuery {
  const query: TimeListQuery = {
    date: parseBookableDate(single(params.date), today) ?? today,
    sport: parseSportParam(single(params.sport)) ?? "tennis",
  };
  const length = parseLength(single(params.length));
  if (length !== undefined) query.length = length;
  const part = parsePartParam(single(params.part));
  if (part) query.part = part;
  return query;
}

/** Today and the days after it, BOOKABLE_DAYS in all. */
export function bookableDays(today: Temporal.PlainDate): Temporal.PlainDate[] {
  return Array.from({ length: BOOKABLE_DAYS }, (_, i) =>
    today.add({ days: i }),
  );
}

export interface DayChoice {
  /** ISO date, club-local: 2026-12-17 */
  value: string;
  /** Thu */
  weekday: string;
  /** 17 */
  day: string;
  /** Thursday, December 17 */
  fullLabel: string;
}

export function dayChoice(date: Temporal.PlainDate): DayChoice {
  return {
    value: date.toString(),
    weekday: date.toLocaleString(LOCALE, { weekday: "short" }),
    day: String(date.day),
    fullLabel: longDate(date),
  };
}

/** Thursday, December 17 */
export function longDate(date: Temporal.PlainDate): string {
  return date.toLocaleString(LOCALE, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/** 9:00–10:30 AM, in the club's time zone. */
export function timeRangeLabel(
  start: Temporal.Instant,
  end: Temporal.Instant,
  timeZone: string,
): string {
  const range = new Intl.DateTimeFormat(LOCALE, {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  return tidyTime(range.formatRange(toDate(start), toDate(end)));
}

export interface TimeChoice {
  /** Stable across renders: the start and end instants. */
  id: string;
  /** 9:00–10:30 AM, in the club's time zone. */
  label: string;
  /** 9:00 AM, for the Book button. */
  startLabel: string;
  durationMinutes: number;
  start: string;
  end: string;
}

export interface TimeChoiceGroup {
  partOfDay: PartOfDay;
  label: string;
  slots: TimeChoice[];
}

const PART_OF_DAY_LABEL: Record<PartOfDay, string> = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
};

/**
 * Morning, Afternoon and Evening, each with its times in order. Empty
 * groups are left out, so a quiet evening doesn't show an empty heading.
 */
export function timeChoiceGroups(
  slots: readonly MergedSlot[],
  timeZone: string,
): TimeChoiceGroup[] {
  const range = new Intl.DateTimeFormat(LOCALE, {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
  return groupByPartOfDay(slots, timeZone)
    .filter((group) => group.slots.length > 0)
    .map((group) => ({
      partOfDay: group.partOfDay,
      label: PART_OF_DAY_LABEL[group.partOfDay],
      slots: group.slots.map((slot) => {
        const start = slot.start.toString();
        const end = slot.end.toString();
        return {
          id: `${start}_${end}`,
          label: tidyTime(
            range.formatRange(toDate(slot.start), toDate(slot.end)),
          ),
          startLabel: tidyTime(range.format(toDate(slot.start))),
          durationMinutes: slot.lengthMinutes,
          start,
          end,
        };
      }),
    }));
}

/**
 * The parts of `date` that haven't ended at `now`, in the club's zone: all
 * three on a later day; today, the current part and the ones after it
 * (after noon, no morning). None for a day already gone.
 */
export function partsOfDayAhead(
  date: Temporal.PlainDate,
  now: Temporal.Instant,
  timeZone: string,
): PartOfDay[] {
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const order = Temporal.PlainDate.compare(date, today);
  if (order > 0) return [...PARTS_OF_DAY];
  if (order < 0) return [];
  return PARTS_OF_DAY.slice(PARTS_OF_DAY.indexOf(partOfDay(now, timeZone)));
}

export interface PartOfDayChoice {
  value: PartOfDay;
  /** Morning */
  label: string;
  /** Times in the list that start in this part; 0 means fully booked. */
  count: number;
}

/**
 * The time-of-day filter's choices: each part still `ahead`, with how many
 * of `slots` start in it. None when there is nothing to narrow: no times,
 * or only one part of the day left.
 */
export function partOfDayChoices(
  slots: readonly MergedSlot[],
  timeZone: string,
  ahead: readonly PartOfDay[],
): PartOfDayChoice[] {
  if (slots.length === 0 || ahead.length < 2) return [];
  const counts = new Map<PartOfDay, number>();
  for (const slot of slots) {
    const part = partOfDay(slot.start, timeZone);
    counts.set(part, (counts.get(part) ?? 0) + 1);
  }
  return ahead.map((part) => ({
    value: part,
    label: PART_OF_DAY_LABEL[part],
    count: counts.get(part) ?? 0,
  }));
}

function single(param: Param): string | undefined {
  return Array.isArray(param) ? param[0] : param;
}

function parseBookableDate(
  value: string | undefined,
  today: Temporal.PlainDate,
): Temporal.PlainDate | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  let date: Temporal.PlainDate;
  try {
    // "reject": 2026-02-30 is an error, not quietly March 2.
    date = Temporal.PlainDate.from(value, { overflow: "reject" });
  } catch {
    return null;
  }
  const last = today.add({ days: BOOKABLE_DAYS - 1 });
  if (Temporal.PlainDate.compare(date, today) < 0) return null;
  if (Temporal.PlainDate.compare(date, last) > 0) return null;
  return date;
}

function parseSportParam(value: string | undefined): Sport | null {
  return (SPORTS as readonly string[]).includes(value ?? "")
    ? (value as Sport)
    : null;
}

function parsePartParam(value: string | undefined): PartOfDay | null {
  return (PARTS_OF_DAY as readonly string[]).includes(value ?? "")
    ? (value as PartOfDay)
    : null;
}

function parseLength(value: string | undefined): number | undefined {
  if (!value || !/^\d{1,3}$/.test(value)) return undefined;
  const minutes = Number(value);
  return minutes > 0 ? minutes : undefined;
}

/**
 * ICU puts thin spaces around a range's dash (the design has none), and
 * uses a plain space before AM in one format but a narrow no-break space
 * in the other. Always the no-break one, so "AM" never wraps on its own.
 */
function tidyTime(text: string): string {
  return text.replace(/\s*–\s*/, "–").replace(/\s(?=[AP]M)/g, "\u202f");
}

function toDate(instant: Temporal.Instant): Date {
  return new Date(instant.epochMilliseconds);
}

/** Everything the time list shows for one day and sport. */
export interface TimeListView {
  /** The length shown: the one asked for if the list has it, else the shortest. */
  length?: number;
  /** Every length the list has. */
  lengths: number[];
  days: DayChoice[];
  /** The shown length's times, by part of day. */
  groups: TimeChoiceGroup[];
  partChoices: PartOfDayChoice[];
}

/**
 * The time list's contents from every open slot of the day and sport. The
 * /times page and its mockup both build the list with this, so the mockup
 * shows what the app shows.
 */
export function timeListView(
  slots: readonly MergedSlot[],
  query: Pick<TimeListQuery, "date" | "length">,
  now: Temporal.Instant,
  timeZone: string,
): TimeListView {
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const length = chooseLength(slots, query.length) ?? undefined;
  const shown = length === undefined ? [] : withLength(slots, length);
  return {
    ...(length === undefined ? {} : { length }),
    lengths: lengthsOf(slots),
    days: bookableDays(today).map(dayChoice),
    groups: timeChoiceGroups(shown, timeZone),
    // The clubs already leave out times that have started, so only the
    // filter needs telling which parts of today are over.
    partChoices: partOfDayChoices(
      shown,
      timeZone,
      partsOfDayAhead(query.date, now, timeZone),
    ),
  };
}
