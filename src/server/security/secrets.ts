import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/server/config/env";

/**
 * AES-256-GCM for secrets stored in the database (payment-provider keys).
 * The key is DATA_ENCRYPTION_KEY (32 bytes, base64). `keyVersion` is stored
 * with every ciphertext so the key can be rotated later: add the new key as a
 * new version, re-encrypt, then retire the old one.
 */

export const CURRENT_KEY_VERSION = 1;

export type Encrypted = { ciphertext: Buffer; iv: Buffer; authTag: Buffer; keyVersion: number };

function key(version: number): Buffer {
  if (version !== CURRENT_KEY_VERSION) throw new Error(`Unknown encryption key version ${version}`);
  return Buffer.from(env().DATA_ENCRYPTION_KEY, "base64");
}

/** `aad` binds the ciphertext to its context (e.g. tenant + provider) so it cannot be swapped between rows. */
export function encryptSecret(plaintext: string, aad: string): Encrypted {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(CURRENT_KEY_VERSION), iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext, iv, authTag: cipher.getAuthTag(), keyVersion: CURRENT_KEY_VERSION };
}

export function decryptSecret(e: Encrypted, aad: string): string {
  const decipher = createDecipheriv("aes-256-gcm", key(e.keyVersion), e.iv);
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(e.authTag);
  return Buffer.concat([decipher.update(e.ciphertext), decipher.final()]).toString("utf8");
}

/** Constant-time string comparison for tokens and signatures. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}
