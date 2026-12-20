import "server-only";
import { hash, verify } from "@node-rs/argon2";

// Argon2id with OWASP-recommended baseline parameters (19 MiB, 2 iterations).
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Used when the email is unknown so login takes comparable time either way,
 * which avoids revealing which emails are registered.
 */
const DUMMY_HASH = hash("timing-equaliser-not-a-real-password", OPTIONS);
export async function burnPasswordCheck(password: string): Promise<void> {
  await verifyPassword(await DUMMY_HASH, password);
}
