import "server-only";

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

/**
 * Every enabled club, loaded once per request: the time list and the
 * booking step both ask, and each load is a query plus decryption. No
 * arguments, because React.cache compares them by reference.
 */
const loadEnabledClubAdapters = cache(async (): Promise<ClubAdapter[]> => {
  const { configs, problems } = await loadClubConfigs(
    db,
    encryptionKeyFromEnv(),
  );
  for (const problem of problems) {
    console.error(`Skipping club ${problem.clubId}: ${problem.message}`);
  }
  return configs.map((config) => createClubAdapter(config, db));
});

/**
 * An adapter for every enabled club (or just `ids`). A club that can't be
 * loaded is logged and left out, so the others keep working.
 */
export async function loadClubAdapters(
  ids?: readonly string[],
): Promise<ClubAdapter[]> {
  const adapters = await loadEnabledClubAdapters();
  return ids
    ? adapters.filter((adapter) => ids.includes(adapter.clubId))
    : adapters;
}
