import "server-only";

import { Temporal } from "temporal-polyfill";

import type { Sport } from "@/clubs/adapter";
import { loadClubAdapters } from "@/clubs/load";
import { db } from "@/db/client";

import { createCircuitBreaker } from "./circuit-breaker-service";
import { gatherClubSlots, type UnavailableReason } from "./gather-slots";
import { mergeSlots, type MergedSlot } from "./merge";

export interface OpenTimes {
  /** Merged rows from every club that answered, sorted by start. */
  slots: MergedSlot[];
  /** Clubs whose times are missing, so the page can say so. */
  unavailable: { clubId: string; reason: UnavailableReason }[];
}

/**
 * Every open time for one club-local date and sport, across all enabled
 * clubs. Never throws for a club problem: a failing club is left out and
 * listed in `unavailable`. Availability is always live; only the clubs'
 * reference data is cached (see src/clubs/reference-cache.ts).
 */
export async function getOpenTimes(
  date: Temporal.PlainDate,
  sport: Sport,
): Promise<OpenTimes> {
  const adapters = await loadClubAdapters();
  const results = await gatherClubSlots(adapters, {
    date,
    sport,
    now: Temporal.Now.instant(),
    breaker: createCircuitBreaker(db),
  });

  return {
    slots: mergeSlots(
      results.flatMap((r) =>
        r.status === "ok" ? [{ clubId: r.clubId, slots: r.slots }] : [],
      ),
    ),
    unavailable: results.flatMap((r) =>
      r.status === "unavailable"
        ? [{ clubId: r.clubId, reason: r.reason }]
        : [],
    ),
  };
}
