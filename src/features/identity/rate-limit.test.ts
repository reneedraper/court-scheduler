import { describe, expect, it } from "vitest";

import { clientIp } from "./rate-limit";

describe("clientIp", () => {
  it("takes the first address from x-forwarded-for", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.7, 10.0.0.1",
    });

    expect(clientIp(headers)).toBe("203.0.113.7");
  });

  it("trims spaces around the forwarded address", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": " 203.0.113.7 " }))).toBe(
      "203.0.113.7",
    );
  });

  it("falls back to x-real-ip without x-forwarded-for", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.9" }))).toBe(
      "198.51.100.9",
    );
  });

  it("falls back to x-real-ip when x-forwarded-for is empty", () => {
    const headers = new Headers({
      "x-forwarded-for": "",
      "x-real-ip": "198.51.100.9",
    });

    expect(clientIp(headers)).toBe("198.51.100.9");
  });

  it("says unknown with neither header", () => {
    expect(clientIp(new Headers())).toBe("unknown");
  });
});
