import "server-only";

import type { Db } from "@/db/client";

import type { ClubAdapter } from "./adapter";
import { createNorthsideAdapter } from "./northside/adapter";
import { createRiversideAdapter } from "./riverside/adapter";
import { createRiversideClient } from "./riverside/client";
import { createRiversideMemberStore } from "./riverside/member-sync";

/** One row of the clubs table, with the API key already decrypted. */
export interface ClubConfig {
  id: string;
  /** Which adapter speaks this club's API, e.g. "northside-v1". */
  adapter: string;
  baseUrl: string;
  apiKey: string;
  timeZone: string;
}

/**
 * Adapters live in code; each clubs row picks one by name. Club number
 * three on a vendor we already support is a new row, not new code; a new
 * vendor is one new folder and one line here.
 */
const factories: Record<string, (club: ClubConfig, db: Db) => ClubAdapter> = {
  "northside-v1": (club) =>
    createNorthsideAdapter({
      clubId: club.id,
      baseUrl: club.baseUrl,
      apiKey: club.apiKey,
    }),
  "riverside-v1": (club, db) => {
    const config = {
      clubId: club.id,
      baseUrl: club.baseUrl,
      apiKey: club.apiKey,
      timeZone: club.timeZone,
    };
    const client = createRiversideClient(config);
    return createRiversideAdapter(config, {
      client,
      members: createRiversideMemberStore(db, club.id, client),
    });
  },
};

export function createClubAdapter(club: ClubConfig, db: Db): ClubAdapter {
  const factory = factories[club.adapter];
  if (!factory) {
    throw new Error(`Club ${club.id} uses unknown adapter "${club.adapter}"`);
  }
  return factory(club, db);
}
