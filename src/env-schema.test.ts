import { describe, expect, it } from "vitest";

import { parseEnv } from "./env-schema";

const BASE = { DATABASE_URL: "postgresql://localhost:5432/postgres" };
const TWILIO = {
  TWILIO_ACCOUNT_SID: "AC123",
  TWILIO_AUTH_TOKEN: "token",
  TWILIO_FROM: "+13035550100",
};

describe("parseEnv code sender", () => {
  it("shows codes on screen with no Twilio keys", () => {
    expect(parseEnv(BASE).CODE_SENDER).toBe("dev-panel");
  });

  it("texts codes when all three Twilio keys are set", () => {
    expect(parseEnv({ ...BASE, ...TWILIO }).CODE_SENDER).toBe("twilio");
  });

  it("shows codes on screen when a Twilio key is missing", () => {
    const twoKeys = { ...TWILIO, TWILIO_FROM: undefined };

    expect(parseEnv({ ...BASE, ...twoKeys }).CODE_SENDER).toBe("dev-panel");
  });

  it("keeps an explicit dev panel even with Twilio keys", () => {
    expect(
      parseEnv({ ...BASE, ...TWILIO, CODE_SENDER: "dev-panel" }).CODE_SENDER,
    ).toBe("dev-panel");
  });

  it("refuses a code sender it doesn't know", () => {
    expect(() =>
      parseEnv({ ...BASE, CODE_SENDER: "carrier-pigeon" }),
    ).toThrow();
  });
});
