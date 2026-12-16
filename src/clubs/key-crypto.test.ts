import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  ApiKeyDecryptionError,
  decryptApiKey,
  encryptApiKey,
  parseEncryptionKey,
} from "./key-crypto";

const KEY = randomBytes(32);
const API_KEY = "sk_live_7f3a9c21-shared-club-key";

function caught(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error("expected it to throw");
}

describe("encryptApiKey and decryptApiKey", () => {
  it("decrypt what they encrypt for the same club", () => {
    const stored = encryptApiKey(API_KEY, KEY, "northside");

    expect(decryptApiKey(stored, KEY, "northside")).toBe(API_KEY);
  });

  it("never store the API key in readable form", () => {
    expect(encryptApiKey(API_KEY, KEY, "northside")).not.toContain(API_KEY);
  });

  it("produce a different stored value each time for the same key", () => {
    const first = encryptApiKey(API_KEY, KEY, "northside");
    const second = encryptApiKey(API_KEY, KEY, "northside");

    expect(first).not.toBe(second);
  });

  it("round-trip an empty key and non-ASCII text", () => {
    for (const apiKey of ["", "clé-ü-🔑"]) {
      const stored = encryptApiKey(apiKey, KEY, "northside");
      expect(decryptApiKey(stored, KEY, "northside")).toBe(apiKey);
    }
  });
});

describe("decryptApiKey refuses", () => {
  it("a value encrypted with another encryption key", () => {
    const stored = encryptApiKey(API_KEY, randomBytes(32), "northside");

    expect(
      caught(() => decryptApiKey(stored, KEY, "northside")),
    ).toBeInstanceOf(ApiKeyDecryptionError);
  });

  it("a value copied from another club's row", () => {
    const stored = encryptApiKey(API_KEY, KEY, "northside");

    expect(
      caught(() => decryptApiKey(stored, KEY, "riverside")),
    ).toBeInstanceOf(ApiKeyDecryptionError);
  });

  it("a value whose ciphertext was changed", () => {
    const [version, iv, tag, ciphertext] = encryptApiKey(
      API_KEY,
      KEY,
      "northside",
    ).split(".");
    const flipped = Buffer.from(ciphertext, "base64url");
    flipped[0] ^= 1;
    const tampered = [version, iv, tag, flipped.toString("base64url")].join(
      ".",
    );

    expect(
      caught(() => decryptApiKey(tampered, KEY, "northside")),
    ).toBeInstanceOf(ApiKeyDecryptionError);
  });

  it("a value that isn't in the v1 format", () => {
    const error = caught(() =>
      decryptApiKey("not-a-real-key", KEY, "northside"),
    );

    expect((error as Error).message).toBe(
      "club northside: stored API key isn't in the v1 format",
    );
  });

  it("without putting the API key in the error message", () => {
    const stored = encryptApiKey(API_KEY, randomBytes(32), "northside");

    const error = caught(() => decryptApiKey(stored, KEY, "northside"));

    expect((error as Error).message).not.toContain(API_KEY);
  });
});

describe("parseEncryptionKey", () => {
  it("accepts 32 bytes in base64", () => {
    const base64 = KEY.toString("base64");

    expect(parseEncryptionKey(base64).equals(KEY)).toBe(true);
  });

  it.each([
    ["16 bytes", randomBytes(16).toString("base64")],
    ["64 bytes", randomBytes(64).toString("base64")],
    ["an empty string", ""],
    ["text that isn't base64", "not base64 at all, just a passphrase!!"],
  ])("rejects %s", (_, value) => {
    expect(() => parseEncryptionKey(value)).toThrow(
      "CLUB_KEY_ENCRYPTION_KEY must be 32 bytes, base64",
    );
  });
});
