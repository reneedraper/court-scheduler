// Reads .env.staging.local: the hosted Supabase project's settings, used
// by dev:staging, db:push and club:upsert --target remote. Reading it
// explicitly (instead of trusting process.env) means a "remote" command
// can never fall back to the local database, or the other way round.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export const STAGING_FILE = ".env.staging.local";

/** The staging values, or exits with a clear message if any are missing. */
export function readStagingEnv(required) {
  if (!existsSync(STAGING_FILE)) {
    console.error(
      `${STAGING_FILE} is missing. Copy .env.staging.example and fill it in.`,
    );
    process.exit(1);
  }
  const values = parseEnv(readFileSync(STAGING_FILE, "utf8"));
  const missing = required.filter((name) => !values[name]);
  if (missing.length > 0) {
    console.error(`${STAGING_FILE} is missing ${missing.join(", ")}.`);
    process.exit(1);
  }
  return values;
}
