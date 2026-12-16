// Pure: turns each club's open slots into the one list people pick from.
// Slots merge only when sport, start and end are all identical (the brief
// says so); different lengths stay separate rows. Club choice happens later,
// at booking, so each row keeps every court that could take it.
import { Temporal } from "temporal-polyfill";

import type { OpenSlot, Sport } from "@/clubs/adapter";

/** One club's answer for a day and sport. */
export interface ClubSlots {
  clubId: string;
  slots: readonly OpenSlot[];
}

/** One court, at one club, that could take a merged slot. */
export interface SlotCandidate {
  clubId: string;
  courtId: string;
  courtName: string;
  sharedCourt: boolean;
  /** The club's own reservation type or activity code. */
  activity: string;
}

/** One row in the time list. */
export interface MergedSlot {
  sport: Sport;
  start: Temporal.Instant;
  end: Temporal.Instant;
  lengthMinutes: number;
  /** Sorted by club id, then court id. Never empty. */
  candidates: SlotCandidate[];
}

/** In the order they happen. */
export const PARTS_OF_DAY = ["morning", "afternoon", "evening"] as const;

export type PartOfDay = (typeof PARTS_OF_DAY)[number];

export interface PartOfDayGroup {
  partOfDay: PartOfDay;
  slots: MergedSlot[];
}

/** Starts before noon are morning; from 5 PM on, evening. */
const AFTERNOON_FROM = Temporal.PlainTime.from("12:00");
const EVENING_FROM = Temporal.PlainTime.from("17:00");

/**
 * Merges every club's slots into rows keyed by (sport, start, end), sorted
 * by start, then length, then sport, so the order never depends on which
 * club answered first. Slots whose end is not after their start are
 * dropped, and a court listed twice for the same row counts once.
 */
export function mergeSlots(clubs: readonly ClubSlots[]): MergedSlot[] {
  const rows = new Map<string, MergedSlot>();

  for (const { clubId, slots } of clubs) {
    for (const slot of slots) {
      if (Temporal.Instant.compare(slot.end, slot.start) <= 0) continue;

      // Epoch nanoseconds, so the same instant written with different
      // offsets ("…T15:00Z" and "…T08:00-07:00") lands in one row.
      const key = `${slot.sport}|${slot.start.epochNanoseconds}|${slot.end.epochNanoseconds}`;
      let row = rows.get(key);
      if (!row) {
        row = {
          sport: slot.sport,
          start: slot.start,
          end: slot.end,
          lengthMinutes: slot.start.until(slot.end).total("minutes"),
          candidates: [],
        };
        rows.set(key, row);
      }

      const alreadyListed = row.candidates.some(
        (c) =>
          c.clubId === clubId &&
          c.courtId === slot.courtId &&
          c.activity === slot.activity,
      );
      if (!alreadyListed) {
        row.candidates.push({
          clubId,
          courtId: slot.courtId,
          courtName: slot.courtName,
          sharedCourt: slot.sharedCourt,
          activity: slot.activity,
        });
      }
    }
  }

  const merged = [...rows.values()];
  for (const row of merged) row.candidates.sort(compareCandidates);
  return merged.sort(
    (a, b) =>
      Temporal.Instant.compare(a.start, b.start) ||
      a.lengthMinutes - b.lengthMinutes ||
      a.sport.localeCompare(b.sport),
  );
}

/** Every length in the list, shortest first, each once. */
export function lengthsOf(slots: readonly MergedSlot[]): number[] {
  return [...new Set(slots.map((s) => s.lengthMinutes))].sort((a, b) => a - b);
}

/**
 * The length the picker starts on: `requested` when the list has it,
 * otherwise the shortest. Null when the list is empty.
 */
export function chooseLength(
  slots: readonly MergedSlot[],
  requested?: number,
): number | null {
  const lengths = lengthsOf(slots);
  if (requested !== undefined && lengths.includes(requested)) return requested;
  return lengths[0] ?? null;
}

/** Only the rows of one length, order kept. */
export function withLength(
  slots: readonly MergedSlot[],
  lengthMinutes: number,
): MergedSlot[] {
  return slots.filter((s) => s.lengthMinutes === lengthMinutes);
}

/**
 * Groups rows by the start's local clock time in `timeZone`: morning before
 * noon, afternoon until 5 PM, evening after. Always returns the three groups
 * in order (empty ones included), each keeping the input order.
 */
export function groupByPartOfDay(
  slots: readonly MergedSlot[],
  timeZone: string,
): PartOfDayGroup[] {
  const groups: Record<PartOfDay, MergedSlot[]> = {
    morning: [],
    afternoon: [],
    evening: [],
  };
  for (const slot of slots) {
    groups[partOfDay(slot.start, timeZone)].push(slot);
  }
  return PARTS_OF_DAY.map((p) => ({
    partOfDay: p,
    slots: groups[p],
  }));
}

export function partOfDay(
  start: Temporal.Instant,
  timeZone: string,
): PartOfDay {
  const clock = start.toZonedDateTimeISO(timeZone).toPlainTime();
  if (Temporal.PlainTime.compare(clock, AFTERNOON_FROM) < 0) return "morning";
  if (Temporal.PlainTime.compare(clock, EVENING_FROM) < 0) return "afternoon";
  return "evening";
}

function compareCandidates(a: SlotCandidate, b: SlotCandidate): number {
  return (
    a.clubId.localeCompare(b.clubId) ||
    a.courtId.localeCompare(b.courtId) ||
    a.activity.localeCompare(b.activity)
  );
}
