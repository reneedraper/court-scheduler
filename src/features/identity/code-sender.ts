import "server-only";

import { and, eq, gt, lte } from "drizzle-orm";

import type { Db } from "@/db/client";
import { devCodes } from "@/db/schema";

import type { E164 } from "./phone";

/** How long a sign-in code lasts. Matches Supabase's sms otp_expiry. */
export const CODE_LIFETIME_MS = 5 * 60 * 1000;

/** Delivers a sign-in code that Supabase Auth generated. */
export interface CodeSender {
  send(phone: E164, code: string): Promise<void>;
}

/**
 * The on-screen dev panel: stores the code for the request that asked for
 * it to take (see takeDevCode). Anyone can sign in as any number this way,
 * which is the point of a demo and why the README says so.
 */
export function devPanelSender(db: Db, now = () => new Date()): CodeSender {
  return {
    async send(phone, code) {
      const expiresAt = new Date(now().getTime() + CODE_LIFETIME_MS);
      await db
        .insert(devCodes)
        .values({ phoneE164: phone, code, expiresAt })
        .onConflictDoUpdate({
          target: devCodes.phoneE164,
          set: { code, expiresAt, createdAt: now() },
        });
    },
  };
}

/**
 * Takes the dev panel's code for this phone: returns it once, then it's
 * gone. Null when there is none or it has expired.
 */
export async function takeDevCode(
  db: Db,
  phone: E164,
  now = new Date(),
): Promise<string | null> {
  const [row] = await db
    .delete(devCodes)
    .where(and(eq(devCodes.phoneE164, phone), gt(devCodes.expiresAt, now)))
    .returning({ code: devCodes.code });
  // Expired codes for this phone are useless; clear them too.
  if (!row) {
    await db
      .delete(devCodes)
      .where(and(eq(devCodes.phoneE164, phone), lte(devCodes.expiresAt, now)));
  }
  return row?.code ?? null;
}

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  /** The sending number, E.164. */
  from: string;
}

export class CodeSendError extends Error {
  override name = "CodeSendError";
}

/** Texts the code with Twilio's Messages API. */
export function twilioSender(
  config: TwilioConfig,
  fetchImpl: typeof fetch = fetch,
): CodeSender {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`;
  const auth = Buffer.from(`${config.accountSid}:${config.authToken}`).toString(
    "base64",
  );
  return {
    async send(phone, code) {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            To: phone,
            From: config.from,
            Body: `Your Deuce code is ${code}. It expires in 5 minutes.`,
          }),
          signal: AbortSignal.timeout(5000),
        });
      } catch (error) {
        throw new CodeSendError("Twilio could not be reached", {
          cause: error,
        });
      }
      // The phone number and code stay out of the message: it gets logged.
      if (!response.ok) {
        throw new CodeSendError(`Twilio refused the text (${response.status})`);
      }
    },
  };
}
