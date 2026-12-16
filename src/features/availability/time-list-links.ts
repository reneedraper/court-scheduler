// The time list's URLs. Kept apart from time-list.ts so the client
// component that builds them doesn't pull Temporal into the browser.
import type { Sport } from "@/clubs/adapter";

import type { PartOfDay } from "./merge";

/**
 * Where the Book button goes: the next step, with this exact time. `path`
 * is only changed by the mockups.
 */
export function bookHref(
  sport: Sport,
  slot: { start: string; end: string },
  path = "/book",
): string {
  const params = new URLSearchParams({
    sport,
    start: slot.start,
    end: slot.end,
  });
  return `${path}?${params}`;
}

/**
 * The time list URL for a day, sport, and optional length and time of
 * day. `path` is only changed by the mockups.
 */
export function timesHref(
  query: {
    date: string;
    sport: Sport;
    length?: number;
    part?: PartOfDay;
  },
  path = "/times",
): string {
  const params = new URLSearchParams({ date: query.date, sport: query.sport });
  if (query.length !== undefined) params.set("length", String(query.length));
  if (query.part) params.set("part", query.part);
  return `${path}?${params}`;
}
