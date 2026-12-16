import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";

import type { Db } from "@/db/client";
import { clubs } from "@/db/schema";

import { decryptApiKey } from "./key-crypto";
import type { ClubConfig } from "./registry";

export interface ClubConfigs {
  configs: ClubConfig[];
  /**
   * Enabled clubs we couldn't load, e.g. an API key that won't decrypt.
   * One broken row must not take the other clubs down with it, so the
   * caller logs these and carries on (the aggregator pattern).
   */
  problems: { clubId: string; message: string }[];
}

/**
 * Loads enabled clubs from the clubs table and decrypts their API keys.
 * Pass `ids` to load only those clubs.
 */
export async function loadClubConfigs(
  db: Db,
  encryptionKey: Buffer,
  ids?: readonly string[],
): Promise<ClubConfigs> {
  const rows = await db
    .select({
      id: clubs.id,
      name: clubs.name,
      adapter: clubs.adapter,
      baseUrl: clubs.baseUrl,
      apiKeyEncrypted: clubs.apiKeyEncrypted,
      timezone: clubs.timezone,
    })
    .from(clubs)
    .where(
      and(
        eq(clubs.enabled, true),
        ids ? inArray(clubs.id, [...ids]) : undefined,
      ),
    )
    .orderBy(asc(clubs.id));

  const result: ClubConfigs = { configs: [], problems: [] };
  for (const row of rows) {
    try {
      result.configs.push({
        id: row.id,
        name: row.name,
        adapter: row.adapter,
        baseUrl: row.baseUrl,
        apiKey: decryptApiKey(row.apiKeyEncrypted, encryptionKey, row.id),
        timeZone: row.timezone,
      });
    } catch (error) {
      result.problems.push({
        clubId: row.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return result;
}
