// `npm run dev:staging`: the dev server against the HOSTED Supabase
// project (real data). Values from .env.staging.local go into the
// environment first, and Next.js never overrides a variable that's already
// set, so they win over .env.development. Extra arguments go to next dev,
// e.g. `npm run dev:staging -- -p 3001`.
import { spawn } from "node:child_process";

import { readStagingEnv } from "./staging-env.mjs";

const staging = readStagingEnv([
  "DATABASE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
]);

console.log(
  "\n  STAGING: hosted database and sign-in. Real data, real bookings.\n",
);

const child = spawn("npx", ["next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, ...staging },
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
child.on("exit", (code) => process.exit(code ?? 1));
