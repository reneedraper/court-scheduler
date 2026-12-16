// Applies supabase/migrations to the hosted Supabase database.
// Reads DATABASE_MIGRATION_URL (the session pooler, port 5432) from
// .env.staging.local. Extra arguments are passed on, e.g.
// `npm run db:push -- --dry-run`.
import { spawnSync } from "node:child_process";

import { readStagingEnv } from "./staging-env.mjs";

const url = readStagingEnv(["DATABASE_MIGRATION_URL"]).DATABASE_MIGRATION_URL;

const { status } = spawnSync(
  "npx",
  ["supabase", "db", "push", `--remote=${url}`, ...process.argv.slice(2)],
  { stdio: "inherit" },
);
process.exit(status ?? 1);
