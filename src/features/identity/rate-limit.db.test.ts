// Runs against the Supabase local stack (npm run db:start), never the
// hosted database.
import { randomUUID } from "node:crypto";

import { like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { rateLimits } from "@/db/schema";
import * as schema from "@/db/schema";

import { allowRequest, type Limit } from "./rate-limit";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const sql = postgres(LOCAL_DB, { prepare: false, max: 5, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

const NOW = new Date("2026-12-16T18:00:00Z");
const secondsLater = (s: number) => new Date(NOW.getTime() + s * 1000);

/** A limit of its own per test, so tests never share counters. */
function limit(max = 3): Limit {
  return { name: `test-${randomUUID()}`, max, windowSeconds: 60 };
}

async function hits(l: Limit, client: string, times: number, at = NOW) {
  const results: boolean[] = [];
  for (let i = 0; i < times; i++) {
    results.push(await allowRequest(db, l, client, at));
  }
  return results;
}

afterEach(async () => {
  await db.delete(rateLimits).where(like(rateLimits.key, "test-%"));
});

afterAll(async () => {
  await sql.end();
});

describe("allowRequest", () => {
  it("allows requests up to the limit and refuses the next", async () => {
    expect(await hits(limit(3), "203.0.113.7", 4)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it("counts each client separately", async () => {
    const l = limit(1);
    await hits(l, "203.0.113.7", 1);

    expect(await allowRequest(db, l, "198.51.100.9", NOW)).toBe(true);
  });

  it("counts each limit separately for one client", async () => {
    await hits(limit(1), "203.0.113.7", 1);

    expect(await allowRequest(db, limit(1), "203.0.113.7", NOW)).toBe(true);
  });

  it("allows again once the window has passed", async () => {
    const l = limit(1);
    await hits(l, "203.0.113.7", 2);

    expect(await allowRequest(db, l, "203.0.113.7", secondsLater(60))).toBe(
      true,
    );
  });

  it("still refuses one second before the window ends", async () => {
    const l = limit(1);
    await hits(l, "203.0.113.7", 1);

    expect(await allowRequest(db, l, "203.0.113.7", secondsLater(59))).toBe(
      false,
    );
  });

  it("allows exactly the limit when twenty requests race", async () => {
    const l = limit(5);

    const results = await Promise.all(
      Array.from({ length: 20 }, () => allowRequest(db, l, "203.0.113.7", NOW)),
    );

    expect(results.filter(Boolean)).toHaveLength(5);
  });

  it("stores a hash of the client, never the address", async () => {
    const l = limit();
    await hits(l, "203.0.113.7", 1);

    const rows = await db
      .select({ key: rateLimits.key })
      .from(rateLimits)
      .where(like(rateLimits.key, `${l.name}:%`));
    expect(rows.map((r) => r.key.includes("203.0.113.7"))).toEqual([false]);
  });
});
