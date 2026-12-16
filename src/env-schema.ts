import { z } from "zod";

// What the app reads from its environment, checked. Only env.ts passes
// process.env in: no other file reads it. Add variables here as features
// need them.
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
   * Where sign-in codes go. "dev-panel" shows the code on screen to the
   * browser that asked, so anyone can run the demo. "twilio" texts it and
   * needs the three TWILIO_ variables. Unset: Twilio when all three are
   * set, else the dev panel (see codeSender).
   */
  CODE_SENDER: z.enum(["dev-panel", "twilio"]).optional(),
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

/**
 * Reads the environment. Setting the Twilio keys alone switches codes to
 * Twilio: before, it took CODE_SENDER=twilio too, and keys without it
 * left codes on screen in production (security review, 2026-12-16).
 */
export function parseEnv(source: Record<string, string | undefined>) {
  const parsed = schema.parse(source);
  return { ...parsed, CODE_SENDER: codeSender(parsed) };
}

function codeSender(parsed: z.infer<typeof schema>): "dev-panel" | "twilio" {
  if (parsed.CODE_SENDER) return parsed.CODE_SENDER;
  const twilio =
    parsed.TWILIO_ACCOUNT_SID && parsed.TWILIO_AUTH_TOKEN && parsed.TWILIO_FROM;
  return twilio ? "twilio" : "dev-panel";
}
