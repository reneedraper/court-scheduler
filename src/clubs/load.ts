import "server-only";

import { io } from "next/cache";
import { cache } from "react";

import { db } from "@/db/client";
import { env } from "@/env";

import type { ClubAdapter } from "./adapter";
import { loadClubConfigs } from "./config";
import { parseEncryptionKey } from "./key-crypto";
import { createClubAdapter } from "./registry";

/** CLUB_KEY_ENCRYPTION_KEY, checked. Throws a message saying what to do. */
export function encryptionKeyFromEnv(): Buffer {
  const value = env.CLUB_KEY_ENCRYPTION_KEY;
  if (!value) {
    throw new Error(
      "CLUB_KEY_ENCRYPTION_KEY is not set (see .env.example): club API keys can't be decrypted",
    );
  }
  return parseEncryptionKey(value);
}

/** What the pages may show about a club: never its URL or key. */
export interface ClubSummary {
  id: string;
  name: string;
  timeZone: string;
}

/**
 * Every enabled club, loaded once per request: the time list and the
 * booking step both ask, and each load is a query plus decryption. No
 * arguments, because React.cache compares them by reference.
 */
const loadEnabledClubs = cache(async () => {
  // Always per request, never while the build prerenders a page: it reads
  // the database and decrypts keys, and the build has neither (cacheComponents).
  await io();
  const { configs, problems } = await loadClubConfigs(
    db,
    encryptionKeyFromEnv(),
  );
  for (const problem of problems) {
    console.error(`Skipping club ${problem.clubId}: ${problem.message}`);
  }
  return {
    summaries: configs.map(({ id, name, timeZone }): ClubSummary => ({
      id,
      name,
      timeZone,
    })),
    adapters: configs.map((config) => createClubAdapter(config, db)),
  };
});

/** Every enabled club that loaded, sorted by id. */
export async function loadClubSummaries(): Promise<ClubSummary[]> {
  return (await loadEnabledClubs()).summaries;
}

/**
 * An adapter for every enabled club (or just `ids`). A club that can't be
 * loaded is logged and left out, so the others keep working.
 */
export async function loadClubAdapters(
  ids?: readonly string[],
): Promise<ClubAdapter[]> {
  const { adapters } = await loadEnabledClubs();
  return ids
    ? adapters.filter((adapter) => ids.includes(adapter.clubId))
    : adapters;
}
