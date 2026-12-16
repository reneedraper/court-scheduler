import { db } from "@/db/client";
import { env } from "@/env";
import {
  devPanelSender,
  twilioSender,
  type CodeSender,
} from "@/features/identity/code-sender";
import { handleSendSmsHook } from "@/features/identity/send-sms-hook";

function codeSender(): CodeSender {
  if (env.CODE_SENDER === "dev-panel") return devPanelSender(db);
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM } = env;
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM) {
    throw new Error(
      "CODE_SENDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM.",
    );
  }
  return twilioSender({
    accountSid: TWILIO_ACCOUNT_SID,
    authToken: TWILIO_AUTH_TOKEN,
    from: TWILIO_FROM,
  });
}

/** Supabase Auth's Send SMS hook (configured in supabase/config.jsonc). */
export async function POST(request: Request) {
  return handleSendSmsHook(request, env.SEND_SMS_HOOK_SECRETS, codeSender());
}
