import "server-only";

import { z } from "zod";

// The only file allowed to read process.env. Add variables here as
// features need them.
const schema = z.object({
  /** Supabase transaction pooler (port 6543). */
  DATABASE_URL: z.url(),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export const env = schema.parse(process.env);
