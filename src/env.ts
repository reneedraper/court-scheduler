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
  /**
   * Supabase Auth, for phone sign-in. Optional so a deploy without them
   * still builds; supabaseServerClient explains what's missing.
   */
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  /** Signs Supabase's calls to /api/auth/send-sms ("v1,whsec_…"). */
  SEND_SMS_HOOK_SECRETS: z.string().optional(),
  /**
   * Where sign-in codes go. "dev-panel" (the default) shows the code on
   * screen to the browser that asked, so anyone can run the demo.
   * "twilio" texts it and needs the three TWILIO_ variables.
   */
  CODE_SENDER: z.enum(["dev-panel", "twilio"]).default("dev-panel"),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  /** The Twilio number codes are sent from, in E.164 form. */
  TWILIO_FROM: z.string().optional(),
  /**
   * Per-IP limits, per 15 minutes: codes sent, and codes checked. Local
   * dev raises them (.env.development): Playwright signs in from one
   * address many times.
   */
  CODE_SENDS_PER_IP: z.coerce.number().int().positive().default(10),
  CODE_CHECKS_PER_IP: z.coerce.number().int().positive().default(30),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export const env = schema.parse(process.env);
