import "server-only";

import { Webhook } from "standardwebhooks";
import { z } from "zod";

import type { CodeSender } from "./code-sender";
import { toE164 } from "./phone";
import { describeError } from "@/lib/describe-error";

// Supabase Auth calls this with every sign-in code (the Send SMS hook).
// Only the fields we use are checked: Supabase may add others.
const payloadSchema = z.object({
  user: z.object({ phone: z.string() }),
  sms: z.object({ otp: z.string().regex(/^\d{4,10}$/) }),
});

/** The error shape Supabase Auth expects back from an HTTP hook. */
function hookError(status: number, message: string) {
  return Response.json({ error: { http_code: status, message } }, { status });
}

/**
 * Verifies the Standard Webhooks signature, then hands the code to the
 * sender. `secrets` is the value Supabase shows: "v1,whsec_<base64>".
 */
export async function handleSendSmsHook(
  request: Request,
  secrets: string | undefined,
  sender: CodeSender,
): Promise<Response> {
  if (!secrets?.startsWith("v1,whsec_")) {
    console.error("send-sms hook: SEND_SMS_HOOK_SECRETS is not set");
    return hookError(500, "The code sender is not configured.");
  }

  const body = await request.text();
  let payload: unknown;
  try {
    payload = new Webhook(secrets.slice("v1,whsec_".length)).verify(
      body,
      Object.fromEntries(request.headers),
    );
  } catch {
    return hookError(401, "Invalid signature.");
  }

  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return hookError(400, "Unexpected payload.");

  // Supabase stores phones without the "+": "13035550142".
  const phone = toE164(parsed.data.user.phone);
  if (!phone) return hookError(400, "Only US phone numbers are supported.");

  try {
    await sender.send(phone, parsed.data.sms.otp);
  } catch (error) {
    console.error("send-sms hook: sending failed", describeError(error));
    return hookError(502, "We couldn't send the code. Try again.");
  }
  return Response.json({});
}
