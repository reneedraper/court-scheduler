// Points the local clubs table at the fake clubs (npm run fake-clubs), so
// `npm run dev` and Playwright show times without touching a real club.
// Local stack only: the database URL is fixed and never read from env.
// Run by `npm run clubs:seed-local` (seed-local-clubs.mts) and by
// Playwright's global setup.
//
// Safe to repeat: it upserts both rows and closes their circuit breakers,
// so a run of earlier failures doesn't hide a club's times.
import { existsSync } from "node:fs";

import postgres from "postgres";

import { encryptApiKey, parseEncryptionKey } from "../src/clubs/key-crypto.ts";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";

export const FAKE_CLUBS = [
  {
    id: "northside",
    name: "Northside Racquet Club",
    adapter: "northside-v1",
    baseUrl: "http://127.0.0.1:4101",
  },
  {
    id: "riverside",
    name: "Riverside Sports Center",
    adapter: "riverside-v1",
    baseUrl: "http://127.0.0.1:4102",
  },
] as const;

/**
 * The key the app will use: .env.local wins over .env.development, the
 * same order Next.js reads them in (loadEnvFile never overwrites a value
 * that is already set).
 */
function encryptionKey(): Buffer {
  for (const file of [".env.local", ".env.development"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  const value = process.env.CLUB_KEY_ENCRYPTION_KEY;
  if (!value) {
    throw new Error("CLUB_KEY_ENCRYPTION_KEY is not set (.env.development)");
  }
  return parseEncryptionKey(value);
}

export async function seedLocalClubs(): Promise<void> {
  const key = encryptionKey();
  const apiKey = process.env.FAKE_CLUB_API_KEY ?? "fake-key";
  const sql = postgres(LOCAL_DB, {
    prepare: false,
    max: 1,
    onnotice: () => {},
  });
  try {
    for (const club of FAKE_CLUBS) {
      const encrypted = encryptApiKey(apiKey, key, club.id);
      await sql`
        insert into public.clubs
          (id, name, adapter, base_url, api_key_encrypted, timezone, enabled)
        values
          (${club.id}, ${club.name}, ${club.adapter}, ${club.baseUrl},
           ${encrypted}, 'America/Denver', true)
        on conflict (id) do update set
          name = excluded.name,
          adapter = excluded.adapter,
          base_url = excluded.base_url,
          api_key_encrypted = excluded.api_key_encrypted,
          timezone = excluded.timezone,
          enabled = true,
          failure_count = 0,
          open_until = null,
          updated_at = now()
      `;
    }
  } finally {
    await sql.end();
  }
}
