// Pure: Riverside has no availability endpoint, so we work out open slots
// from its opening hours, the day's schedule and each activity's length.
import { Temporal } from "temporal-polyfill";

import type { OpenSlot, Sport } from "../adapter";

/** Riverside's rule: reservations start on a 15-minute boundary. */
export const START_STEP_MINUTES = 15;

const DAY_NAMES = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export interface RiversideDay {
  /** The club-local date. */
  date: Temporal.PlainDate;
  timeZone: string;
  /** Keyed by lowercase day name; "HH:MM" local times. Missing = closed. */
  hours: Record<string, { open: string; close: string }>;
  courts: { courtNumber: number; lines: string[] }[];
  /** Activities with the sport already decided (see ACTIVITY_SPORTS). */
  activities: { code: string; length: number; sport: Sport }[];
  /** Every reservation that day. Only active ones block a court. */
  reservations: {
    courtNumber: number;
    start: Temporal.Instant;
    end: Temporal.Instant;
    status: "active" | "cancelled";
  }[];
}

/**
 * Every slot where `sport` could be booked: each court lined for it, each
 * activity of that sport, starting on every 15-minute mark from opening
 * until the activity no longer fits before closing. A slot is left out if
 * it starts at or before `now`, or overlaps an active reservation on that
 * court of any sport (a tennis booking blocks pickleball on that court).
 */
export function computeOpenSlots(
  day: RiversideDay,
  sport: Sport,
  now: Temporal.Instant,
): OpenSlot[] {
  const hours = day.hours[DAY_NAMES[day.date.dayOfWeek - 1]];
  if (!hours) return [];

  const atLocal = (clock: string) =>
    day.date.toZonedDateTime({
      timeZone: day.timeZone,
      plainTime: Temporal.PlainTime.from(clock),
    });
  // Start on the first 15-minute mark at or after opening.
  const firstStart = atLocal(hours.open)
    .round({
      smallestUnit: "minute",
      roundingIncrement: START_STEP_MINUTES,
      roundingMode: "ceil",
    })
    .toInstant();
  const close = atLocal(hours.close).toInstant();

  const activities = day.activities.filter((a) => a.sport === sport);
  const slots: OpenSlot[] = [];

  for (const court of day.courts) {
    if (!court.lines.includes(sport)) continue;
    const taken = day.reservations.filter(
      (r) => r.courtNumber === court.courtNumber && r.status === "active",
    );
    const sharedCourt = court.lines.length > 1;

    for (const activity of activities) {
      for (
        let start = firstStart;
        Temporal.Instant.compare(
          start.add({ minutes: activity.length }),
          close,
        ) <= 0;
        start = start.add({ minutes: START_STEP_MINUTES })
      ) {
        const end = start.add({ minutes: activity.length });
        if (Temporal.Instant.compare(start, now) <= 0) continue;
        if (taken.some((r) => overlaps(start, end, r.start, r.end))) continue;
        slots.push({
          courtId: String(court.courtNumber),
          courtName: `Court ${court.courtNumber}`,
          sharedCourt,
          sport,
          activity: activity.code,
          start,
          end,
        });
      }
    }
  }
  return slots;
}

/** Half-open ranges: back-to-back bookings (10–11, then 11–12) don't overlap. */
export function overlaps(
  aStart: Temporal.Instant,
  aEnd: Temporal.Instant,
  bStart: Temporal.Instant,
  bEnd: Temporal.Instant,
): boolean {
  return (
    Temporal.Instant.compare(aStart, bEnd) < 0 &&
    Temporal.Instant.compare(bStart, aEnd) < 0
  );
}
