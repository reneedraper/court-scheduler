// Encrypts club API keys for the clubs table (AES-256-GCM). Imports only
// node:crypto, so scripts/club-upsert.ts can run it under plain Node.
//
// Stored format: v1.<iv>.<auth tag>.<ciphertext>, each part base64url.
// The club id is bound in as associated data, so an encrypted key copied
// onto another club's row fails to decrypt instead of being sent to the
// wrong club. The version prefix leaves room for key rotation.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

/** Thrown when a stored key can't be decrypted. Never includes the key. */
export class ApiKeyDecryptionError extends Error {
  override readonly name = "ApiKeyDecryptionError";
}

/**
 * Reads CLUB_KEY_ENCRYPTION_KEY: 32 random bytes, base64. Generate one
 * with: node -e "console.log(crypto.randomBytes(32).toString('base64'))"
 */
export function parseEncryptionKey(base64: string): Buffer {
  const key = Buffer.from(base64, "base64");
  if (key.length !== 32 || key.toString("base64") !== base64.trim()) {
    throw new Error("CLUB_KEY_ENCRYPTION_KEY must be 32 bytes, base64");
  }
  return key;
}

export function encryptApiKey(
  apiKey: string,
  key: Buffer,
  clubId: string,
): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(clubId, "utf8"));
  const ciphertext = Buffer.concat([
    cipher.update(apiKey, "utf8"),
    cipher.final(),
  ]);
  return [VERSION, iv, cipher.getAuthTag(), ciphertext]
    .map((part) =>
      typeof part === "string" ? part : part.toString("base64url"),
    )
    .join(".");
}

export function decryptApiKey(
  stored: string,
  key: Buffer,
  clubId: string,
): string {
  const parts = stored.split(".");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new ApiKeyDecryptionError(
      `club ${clubId}: stored API key isn't in the ${VERSION} format`,
    );
  }
  const [iv, tag, ciphertext] = parts
    .slice(1)
    .map((part) => Buffer.from(part, "base64url"));
  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAAD(Buffer.from(clubId, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Wrong encryption key, tampered value, or a key copied from another
    // club's row. Don't chain the cause: it adds nothing and stays safe.
    throw new ApiKeyDecryptionError(
      `club ${clubId}: stored API key can't be decrypted (wrong CLUB_KEY_ENCRYPTION_KEY, or not this club's key)`,
    );
  }
}
