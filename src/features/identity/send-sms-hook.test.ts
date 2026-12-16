import { Webhook } from "standardwebhooks";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CodeSender } from "./code-sender";
import { handleSendSmsHook } from "./send-sms-hook";

const BASE64_SECRET = Buffer.alloc(32, 7).toString("base64");
const SECRETS = `v1,whsec_${BASE64_SECRET}`;
const URL = "http://localhost/api/auth/send-sms";

function signedRequest(payload: unknown, secret = BASE64_SECRET) {
  const body = JSON.stringify(payload);
  const id = "msg_test";
  const timestamp = new Date();
  const signature = new Webhook(secret).sign(id, timestamp, body);
  return new Request(URL, {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "webhook-id": id,
      "webhook-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
      "webhook-signature": signature,
    },
  });
}

const payload = (phone = "13035550142", otp = "123456") => ({
  user: { id: "user-1", phone },
  sms: { otp },
});

function recordingSender() {
  const sent: [string, string][] = [];
  const sender: CodeSender = {
    send: async (phone, code) => {
      sent.push([phone, code]);
    },
  };
  return { sender, sent };
}

afterEach(() => vi.restoreAllMocks());

describe("handleSendSmsHook", () => {
  it("passes the code and E.164 phone to the sender when the signature is valid", async () => {
    const { sender, sent } = recordingSender();

    await handleSendSmsHook(signedRequest(payload()), SECRETS, sender);

    expect(sent).toEqual([["+13035550142", "123456"]]);
  });

  it("answers 200 with an empty object when the code was sent", async () => {
    const { sender } = recordingSender();

    const response = await handleSendSmsHook(
      signedRequest(payload()),
      SECRETS,
      sender,
    );

    expect([response.status, await response.json()]).toEqual([200, {}]);
  });

  it("rejects a request signed with a different secret with 401", async () => {
    const { sender, sent } = recordingSender();
    const other = Buffer.alloc(32, 9).toString("base64");

    const response = await handleSendSmsHook(
      signedRequest(payload(), other),
      SECRETS,
      sender,
    );

    expect([response.status, sent]).toEqual([401, []]);
  });

  it("rejects a request with no signature headers with 401", async () => {
    const { sender, sent } = recordingSender();
    const request = new Request(URL, {
      method: "POST",
      body: JSON.stringify(payload()),
    });

    const response = await handleSendSmsHook(request, SECRETS, sender);

    expect([response.status, sent]).toEqual([401, []]);
  });

  it("rejects a body changed after signing with 401", async () => {
    const { sender, sent } = recordingSender();
    const signed = signedRequest(payload());
    const tampered = new Request(URL, {
      method: "POST",
      headers: signed.headers,
      body: JSON.stringify(payload("13035559999")),
    });

    const response = await handleSendSmsHook(tampered, SECRETS, sender);

    expect([response.status, sent]).toEqual([401, []]);
  });

  it("answers 500 in Supabase's error shape when the secret isn't configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { sender } = recordingSender();

    const response = await handleSendSmsHook(
      signedRequest(payload()),
      undefined,
      sender,
    );

    expect([response.status, await response.json()]).toEqual([
      500,
      {
        error: {
          http_code: 500,
          message: "The code sender is not configured.",
        },
      },
    ]);
  });

  it("rejects a non-US phone number with 400", async () => {
    const { sender, sent } = recordingSender();

    const response = await handleSendSmsHook(
      signedRequest(payload("447911123456")),
      SECRETS,
      sender,
    );

    expect([response.status, sent]).toEqual([400, []]);
  });

  it("rejects a payload with no code with 400", async () => {
    const { sender, sent } = recordingSender();

    const response = await handleSendSmsHook(
      signedRequest({ user: { phone: "13035550142" }, sms: {} }),
      SECRETS,
      sender,
    );

    expect([response.status, sent]).toEqual([400, []]);
  });

  it("answers 502 without the code in the message when sending fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sender: CodeSender = {
      send: () => Promise.reject(new Error("provider down")),
    };

    const response = await handleSendSmsHook(
      signedRequest(payload()),
      SECRETS,
      sender,
    );

    expect([response.status, await response.json()]).toEqual([
      502,
      {
        error: {
          http_code: 502,
          message: "We couldn't send the code. Try again.",
        },
      },
    ]);
  });
});
