// Runs against the Supabase local stack (npm run db:start), never the
// hosted database.
import { randomBytes } from "node:crypto";

import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { clubs } from "@/db/schema";

import { loadClubConfigs } from "./config";
import { encryptApiKey } from "./key-crypto";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const sql = postgres(LOCAL_DB, { prepare: false, max: 3, onnotice: () => {} });
const db = drizzle(sql, { schema, casing: "snake_case" });

const KEY = randomBytes(32);
// Only these rows: other test files use the clubs table at the same time.
const NORTH = "config-test-north";
const RIVER = "config-test-river";
const BROKEN = "config-test-broken";
const OFF = "config-test-off";
const IDS = [NORTH, RIVER, BROKEN, OFF];

function row(id: string, apiKeyEncrypted: string, enabled = true) {
  return {
    id,
    name: `Test ${id}`,
    adapter: id === RIVER ? "riverside-v1" : "northside-v1",
    baseUrl: "http://127.0.0.1:4101",
    apiKeyEncrypted,
    timezone: "America/Denver",
    enabled,
  };
}

beforeEach(async () => {
  await db.delete(clubs).where(inArray(clubs.id, IDS));
  await db.insert(clubs).values([
    row(NORTH, encryptApiKey("north-key", KEY, NORTH)),
    row(RIVER, encryptApiKey("river-key", KEY, RIVER)),
    // A key encrypted for another club: must not decrypt here.
    row(BROKEN, encryptApiKey("north-key", KEY, NORTH)),
    row(OFF, encryptApiKey("off-key", KEY, OFF), false),
  ]);
});
afterAll(async () => {
  await db.delete(clubs).where(inArray(clubs.id, IDS));
  await sql.end();
});

describe("loadClubConfigs", () => {
  it("decrypts each enabled club's API key", async () => {
    const { configs } = await loadClubConfigs(db, KEY, [NORTH, RIVER]);

    expect(configs).toEqual([
      {
        id: NORTH,
        name: `Test ${NORTH}`,
        adapter: "northside-v1",
        baseUrl: "http://127.0.0.1:4101",
        apiKey: "north-key",
        timeZone: "America/Denver",
      },
      {
        id: RIVER,
        name: `Test ${RIVER}`,
        adapter: "riverside-v1",
        baseUrl: "http://127.0.0.1:4101",
        apiKey: "river-key",
        timeZone: "America/Denver",
      },
    ]);
  });

  it("leaves out disabled clubs", async () => {
    const { configs, problems } = await loadClubConfigs(db, KEY, [OFF]);

    expect([configs, problems]).toEqual([[], []]);
  });

  it("reports a club whose key won't decrypt and still loads the others", async () => {
    const { configs, problems } = await loadClubConfigs(db, KEY, IDS);

    expect(configs.map((c) => c.id)).toEqual([NORTH, RIVER]);
    expect(problems.map((p) => p.clubId)).toEqual([BROKEN]);
  });

  it("reports every club when the encryption key is wrong", async () => {
    const { configs, problems } = await loadClubConfigs(db, randomBytes(32), [
      NORTH,
      RIVER,
    ]);

    expect(configs).toEqual([]);
    expect(problems.map((p) => p.clubId)).toEqual([NORTH, RIVER]);
  });

  it("never puts an API key in a problem message", async () => {
    const { problems } = await loadClubConfigs(db, randomBytes(32), [NORTH]);

    expect(problems[0].message).not.toContain("north-key");
  });
});
