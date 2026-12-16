// Pins how many club calls one time-list view costs, so a change can't
// quietly bring back calls we cut. Drives the real registry wiring
// (adapters + reference cache) against both fake clubs.
import { Temporal } from "temporal-polyfill";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { ClubAdapter, Sport } from "@/clubs/adapter";
import { createClubAdapter, type ClubConfig } from "@/clubs/registry";
import type { Db } from "@/db/client";
import {
  gatherClubSlots,
  type CircuitBreaker,
} from "@/features/availability/gather-slots";
import { mergeSlots } from "@/features/availability/merge";

import { Clock, serveFakeClub, type RunningFakeClub } from "./core.ts";
import { createFakeNorthside } from "./northside.ts";
import { createFakeRiverside } from "./riverside.ts";

const KEY = "test-key";
/** Wednesday 05:00 in Denver: the whole of Thursday is still ahead. */
const NOW = Temporal.Instant.from("2026-12-16T12:00:00Z");
const THURSDAY = Temporal.PlainDate.from("2026-12-17");
const FRIDAY = Temporal.PlainDate.from("2026-12-18");

const clock = new Clock();
let northside: RunningFakeClub;
let riverside: RunningFakeClub;

/** Never opens: these tests are about calls, not failures. */
const closedBreaker: CircuitBreaker = {
  openClubIds: async () => new Set(),
  recordSuccess: async () => {},
  recordFailure: async () => {},
};

// The reference cache is shared by the whole process, so each test makes
// its clubs under fresh ids to start with a cold cache.
let run = 0;
function adapters(): ClubAdapter[] {
  run++;
  const club = (id: string, adapter: string, url: string): ClubConfig => ({
    id: `${id}-${run}`,
    name: id,
    adapter,
    baseUrl: url,
    apiKey: KEY,
    timeZone: "America/Denver",
  });
  // Open slots never touch the database (only member lookups do).
  const noDb = {} as Db;
  return [
    createClubAdapter(club("northside", "northside-v1", northside.url), noDb),
    createClubAdapter(club("riverside", "riverside-v1", riverside.url), noDb),
  ];
}

/** One time-list view, the way the availability service does it. */
async function view(
  clubs: ClubAdapter[],
  date = THURSDAY,
  sport: Sport = "tennis",
) {
  const results = await gatherClubSlots(clubs, {
    date,
    sport,
    now: NOW,
    breaker: closedBreaker,
    log: () => {},
  });
  return mergeSlots(results.flatMap((r) => (r.status === "ok" ? [r] : [])));
}

async function control(club: RunningFakeClub, path: string, body: unknown) {
  await fetch(`${club.url}/__fake/${path}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

const calls = () => ({
  northside: [...northside.requests()].sort(),
  riverside: [...riverside.requests()].sort(),
});

async function clearLogs() {
  for (const club of [northside, riverside]) {
    await control(club, "reset", {});
    await control(club, "clock", { now: NOW.toString() });
  }
}

beforeAll(async () => {
  northside = await serveFakeClub(
    createFakeNorthside({ apiKey: KEY, clock }),
    clock,
    0,
  );
  riverside = await serveFakeClub(
    createFakeRiverside({ apiKey: KEY, clock }),
    clock,
    0,
  );
});
afterAll(() => Promise.all([northside.close(), riverside.close()]));
beforeEach(clearLogs);

describe("club calls per time-list view", () => {
  it("makes 6 calls on the first view, with a cold cache", async () => {
    await view(adapters());

    expect(calls()).toEqual({
      northside: ["GET /availability", "GET /courts", "GET /reservation-types"],
      riverside: ["GET /v1/activities", "GET /v1/facility", "GET /v1/schedule"],
    });
  });

  it("makes only the 2 availability calls on a repeat view", async () => {
    const clubs = adapters();
    await view(clubs);
    await clearLogs();

    await view(clubs);

    expect(calls()).toEqual({
      northside: ["GET /availability"],
      riverside: ["GET /v1/schedule"],
    });
  });

  it("reuses reference data across requests that build new adapters", async () => {
    await view(adapters());
    run--; // Same club ids as the first request, like a second visitor.
    await clearLogs();

    await view(adapters());

    expect(calls()).toEqual({
      northside: ["GET /availability"],
      riverside: ["GET /v1/schedule"],
    });
  });

  it("asks for availability again when the day changes", async () => {
    const clubs = adapters();
    await view(clubs, THURSDAY);
    await clearLogs();

    await view(clubs, FRIDAY);

    expect(calls()).toEqual({
      northside: ["GET /availability"],
      riverside: ["GET /v1/schedule"],
    });
  });

  it("makes 2 calls on a repeat view of another sport", async () => {
    const clubs = adapters();
    await view(clubs, THURSDAY, "tennis");
    await clearLogs();

    await view(clubs, THURSDAY, "pickleball");

    expect(calls()).toEqual({
      northside: ["GET /availability"],
      riverside: ["GET /v1/schedule"],
    });
  });

  it("asks for reference data again after its load failed", async () => {
    const clubs = adapters();
    // All three of Riverside's calls fail, so nothing is cached.
    await control(riverside, "faults", { failNext: 3 });
    await view(clubs);
    await clearLogs();

    await view(clubs);

    expect(calls().riverside).toEqual([
      "GET /v1/activities",
      "GET /v1/facility",
      "GET /v1/schedule",
    ]);
  });

  it("returns the same times from cached reference data", async () => {
    const clubs = adapters();
    const first = await view(clubs);

    const second = await view(clubs);

    expect(second).toEqual(first);
  });
});
