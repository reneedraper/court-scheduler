// Pure: when the time someone picked is gone, the open times closest to
// it, so they can pick again without going back to the list.
import { Temporal } from "temporal-polyfill";

import type { MergedSlot } from "@/features/availability/merge";

export const NEAREST_TIMES_LIMIT = 4;

/**
 * Up to `limit` open times of the same sport and length, closest start
 * first (an earlier one wins a tie), returned in time order. The missed
 * time itself is left out.
 */
export function nearestTimes(
  slots: readonly MergedSlot[],
  missed: Pick<MergedSlot, "sport" | "start" | "end">,
  limit = NEAREST_TIMES_LIMIT,
): MergedSlot[] {
  const length = missed.start.until(missed.end).total("minutes");
  const distance = (slot: MergedSlot) =>
    Math.abs(slot.start.until(missed.start).total("minutes"));

  return slots
    .filter(
      (slot) =>
        slot.sport === missed.sport &&
        slot.lengthMinutes === length &&
        !slot.start.equals(missed.start),
    )
    .sort(
      (a, b) =>
        distance(a) - distance(b) || Temporal.Instant.compare(a.start, b.start),
    )
    .slice(0, Math.max(0, limit))
    .sort((a, b) => Temporal.Instant.compare(a.start, b.start));
}
