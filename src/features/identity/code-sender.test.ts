import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { CodeSendError, twilioSender } from "./code-sender";

const MESSAGES =
  "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json";
const config = {
  accountSid: "AC123",
  authToken: "secret",
  from: "+17205550100",
};

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("twilioSender", () => {
  it("posts the phone, sending number and code to Twilio's Messages API", async () => {
    let form: Record<string, string> = {};
    server.use(
      http.post(MESSAGES, async ({ request }) => {
        form = Object.fromEntries(new URLSearchParams(await request.text()));
        return HttpResponse.json({ sid: "SM1" }, { status: 201 });
      }),
    );

    await twilioSender(config).send("+13035550142", "123456");

    expect(form).toEqual({
      To: "+13035550142",
      From: "+17205550100",
      Body: "Your Deuce code is 123456. It expires in 5 minutes.",
    });
  });

  it("authenticates with the account SID and auth token", async () => {
    let authorization: string | null = null;
    server.use(
      http.post(MESSAGES, ({ request }) => {
        authorization = request.headers.get("authorization");
        return HttpResponse.json({}, { status: 201 });
      }),
    );

    await twilioSender(config).send("+13035550142", "123456");

    expect(authorization).toBe(
      `Basic ${Buffer.from("AC123:secret").toString("base64")}`,
    );
  });

  it("throws CodeSendError with only the status when Twilio refuses", async () => {
    server.use(
      http.post(MESSAGES, () => HttpResponse.json({}, { status: 400 })),
    );

    await expect(
      twilioSender(config).send("+13035550142", "123456"),
    ).rejects.toEqual(new CodeSendError("Twilio refused the text (400)"));
  });

  it("throws CodeSendError when Twilio can't be reached", async () => {
    server.use(http.post(MESSAGES, () => HttpResponse.error()));

    await expect(
      twilioSender(config).send("+13035550142", "123456"),
    ).rejects.toThrow(new CodeSendError("Twilio could not be reached"));
  });
});
