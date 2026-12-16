import "server-only";

import { z } from "zod";

// The only file allowed to read process.env. Add variables here as
// features need them.
const schema = z.object({
  /** Supabase transaction pooler (port 6543). */
  DATABASE_URL: z.url(),
  /**
   * Decrypts club API keys in the clubs table (32 bytes, base64). Optional
   * here so pages that never touch a club still load without it;
   * loadClubConfigs explains what's missing when it is.
   */
  CLUB_KEY_ENCRYPTION_KEY: z.string().optional(),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export const env = schema.parse(process.env);
