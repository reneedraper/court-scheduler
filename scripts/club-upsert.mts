// Adds a club to the clubs table, or updates it, with its API key
// encrypted. Club number three on a vendor we support is one run of this,
// not new code.
//
//   npm run club:upsert -- --target local --id northside \
//     --name "Northside Racquet Club" --adapter northside-v1 \
//     --base-url http://127.0.0.1:4101 --timezone America/Denver
//
// The API key comes from the environment (CLUB_API_KEY by default, or the
// variable --api-key-env names), never the command line, so it stays out
// of shell history; it's read from .env.local. --target is required:
//   local:  the Supabase local stack, with CLUB_KEY_ENCRYPTION_KEY from
//           .env.local.
//   remote: the hosted database, with DATABASE_URL and
//           CLUB_KEY_ENCRYPTION_KEY from .env.staging.local only, so a
//           hosted row is always encrypted with the key Vercel has.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

import postgres from "postgres";

import { encryptApiKey, parseEncryptionKey } from "../src/clubs/key-crypto.ts";

import { readStagingEnv } from "./staging-env.mjs";

const LOCAL_DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
/** Must match the factories in src/clubs/registry.ts. */
const ADAPTERS = ["northside-v1", "riverside-v1"];

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { values } = parseArgs({
  options: {
    target: { type: "string" },
    id: { type: "string" },
    name: { type: "string" },
    adapter: { type: "string" },
    "base-url": { type: "string" },
    timezone: { type: "string" },
    "api-key-env": { type: "string", default: "CLUB_API_KEY" },
    disabled: { type: "boolean", default: false },
  },
});

const { target, id, name, adapter, timezone } = values;
const baseUrl = values["base-url"];
if (target !== "local" && target !== "remote") {
  fail("--target must be local or remote");
}
if (!id || !/^[a-z0-9-]+$/.test(id)) {
  fail("--id must be a slug: lowercase letters, digits and dashes");
}
if (!name) fail("--name is required");
if (!adapter || !ADAPTERS.includes(adapter)) {
  fail(`--adapter must be one of: ${ADAPTERS.join(", ")}`);
}
if (!baseUrl || !/^https?:\/\//.test(baseUrl) || !URL.canParse(baseUrl)) {
  fail("--base-url must be an http(s) URL");
}
try {
  if (!timezone) throw new Error();
  new Intl.DateTimeFormat("en-US", { timeZone: timezone });
} catch {
  fail("--timezone must be an IANA time zone, e.g. America/Denver");
}

const apiKey = process.env[values["api-key-env"]];
if (!apiKey) fail(`${values["api-key-env"]} is not set`);
const staging =
  target === "remote"
    ? readStagingEnv(["DATABASE_URL", "CLUB_KEY_ENCRYPTION_KEY"])
    : undefined;
const encryptionKeyText = staging
  ? staging.CLUB_KEY_ENCRYPTION_KEY
  : process.env.CLUB_KEY_ENCRYPTION_KEY;
if (!encryptionKeyText)
  fail("CLUB_KEY_ENCRYPTION_KEY is not set in .env.local");

let encryptionKey: Buffer;
try {
  encryptionKey = parseEncryptionKey(encryptionKeyText);
} catch (error) {
  fail((error as Error).message);
}

const url = staging ? staging.DATABASE_URL : LOCAL_DB;
if (!url) fail("DATABASE_URL is not set in .env.staging.local");

const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
try {
  const encrypted = encryptApiKey(apiKey, encryptionKey, id);
  const enabled = !values.disabled;
  // Leaves the circuit breaker and member sync cursor alone on update.
  await sql`
    insert into public.clubs
      (id, name, adapter, base_url, api_key_encrypted, timezone, enabled)
    values
      (${id}, ${name}, ${adapter}, ${baseUrl}, ${encrypted}, ${timezone}, ${enabled})
    on conflict (id) do update set
      name = excluded.name,
      adapter = excluded.adapter,
      base_url = excluded.base_url,
      api_key_encrypted = excluded.api_key_encrypted,
      timezone = excluded.timezone,
      enabled = excluded.enabled,
      updated_at = now()
  `;
  console.log(
    `Saved club ${id} (${adapter}, ${enabled ? "enabled" : "disabled"}) to the ${target} database.`,
  );
} finally {
  await sql.end();
}
