// Runs against the Supabase local stack (npm run db:start), never the
// hosted database.
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { Temporal } from "temporal-polyfill";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { clubs } from "@/db/schema";

import {
  COOL_DOWN_SECONDS,
  createCircuitBreaker,
  FAILURE_THRESHOLD,
} from "./circuit-breaker-service";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const sql = postgres(LOCAL_DB, { prepare: false, max: 5, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

// Only these rows: other test files use the clubs table at the same time.
const CLUB = "breaker-test-club";
const OTHER = "breaker-test-other";
const IDS = [CLUB, OTHER];

const NOW = Temporal.Instant.from("2026-12-17T16:00:00Z");
const breaker = createCircuitBreaker(db);

function row(id: string) {
  return {
    id,
    name: `Test ${id}`,
    adapter: "northside-v1",
    baseUrl: "http://127.0.0.1:4101",
    apiKeyEncrypted: "unused",
    timezone: "America/Denver",
  };
}

async function state(id = CLUB) {
  const [r] = await db
    .select({ failureCount: clubs.failureCount, openUntil: clubs.openUntil })
    .from(clubs)
    .where(eq(clubs.id, id));
  return {
    failureCount: r.failureCount,
    openUntil: r.openUntil?.toISOString() ?? null,
  };
}

async function failTimes(n: number, now = NOW) {
  for (let i = 0; i < n; i++) await breaker.recordFailure(CLUB, now);
}

beforeEach(async () => {
  await db.delete(clubs).where(inArray(clubs.id, IDS));
  await db.insert(clubs).values([row(CLUB), row(OTHER)]);
});
afterAll(async () => {
  await db.delete(clubs).where(inArray(clubs.id, IDS));
  await sql.end();
});

const opensAt = NOW.add({ seconds: COOL_DOWN_SECONDS }).toString({
  fractionalSecondDigits: 3,
});

describe("circuit breaker", () => {
  it("starts closed", async () => {
    expect((await breaker.openClubIds(NOW)).has(CLUB)).toBe(false);
  });

  it("counts failures below the threshold without opening", async () => {
    await failTimes(FAILURE_THRESHOLD - 1);

    expect(await state()).toEqual({
      failureCount: FAILURE_THRESHOLD - 1,
      openUntil: null,
    });
  });

  it("opens for the cool-down at the threshold", async () => {
    await failTimes(FAILURE_THRESHOLD);

    expect(await state()).toEqual({
      failureCount: FAILURE_THRESHOLD,
      openUntil: opensAt,
    });
  });

  it("lists a club as open during its cool-down", async () => {
    await failTimes(FAILURE_THRESHOLD);

    const open = await breaker.openClubIds(
      NOW.add({ seconds: COOL_DOWN_SECONDS - 1 }),
    );

    expect([...open].filter((id) => IDS.includes(id))).toEqual([CLUB]);
  });

  it("stops listing a club once its cool-down has passed", async () => {
    await failTimes(FAILURE_THRESHOLD);

    const open = await breaker.openClubIds(
      NOW.add({ seconds: COOL_DOWN_SECONDS }),
    );

    expect(open.has(CLUB)).toBe(false);
  });

  it("reopens on the first failure after the cool-down", async () => {
    await failTimes(FAILURE_THRESHOLD);
    const later = NOW.add({ seconds: COOL_DOWN_SECONDS });

    await breaker.recordFailure(CLUB, later);

    expect((await state()).openUntil).toBe(
      later.add({ seconds: COOL_DOWN_SECONDS }).toString({
        fractionalSecondDigits: 3,
      }),
    );
  });

  it("closes and resets the count after a success", async () => {
    await failTimes(FAILURE_THRESHOLD);

    await breaker.recordSuccess(CLUB);

    expect(await state()).toEqual({ failureCount: 0, openUntil: null });
  });

  it("resets a partial count after a success", async () => {
    await failTimes(FAILURE_THRESHOLD - 1);

    await breaker.recordSuccess(CLUB);

    expect(await state()).toEqual({ failureCount: 0, openUntil: null });
  });

  it("leaves other clubs alone", async () => {
    await failTimes(FAILURE_THRESHOLD);

    expect(await state(OTHER)).toEqual({ failureCount: 0, openUntil: null });
  });

  it("counts every failure when instances fail at the same moment", async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => breaker.recordFailure(CLUB, NOW)),
    );

    expect((await state()).failureCount).toBe(10);
  });

  it("does nothing for an unknown club", async () => {
    await breaker.recordFailure("breaker-test-missing", NOW);

    expect(await state()).toEqual({ failureCount: 0, openUntil: null });
  });
});
