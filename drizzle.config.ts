import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { defineConfig } from "drizzle-kit";

// drizzle-kit only generates SQL; the Supabase CLI applies it.
// Generating doesn't touch a database, so the URL is only needed for
// drizzle-kit's studio and check commands: the hosted one, from
// .env.staging.local.
const staging = existsSync(".env.staging.local")
  ? parseEnv(readFileSync(".env.staging.local", "utf8"))
  : {};

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./supabase/migrations",
  casing: "snake_case",
  migrations: { prefix: "supabase" },
  dbCredentials: { url: staging.DATABASE_MIGRATION_URL ?? "" },
});
