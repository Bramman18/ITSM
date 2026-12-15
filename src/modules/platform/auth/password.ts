import "server-only";
import { hash, verify } from "@node-rs/argon2";

export * from "./password-rules";

// Argon2id with OWASP-recommended parameters (19 MiB memory, 2 iterations, 1 lane).
// @node-rs/argon2 uses Argon2id by default.
const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Used when no account matches, so a failed sign-in for an unknown email takes
 * about as long as one for a real account (prevents email discovery by timing).
 */
let dummyHash: Promise<string> | undefined;
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword("nexora-dummy-password-for-timing");
  await verifyPassword(await dummyHash, password);
  return false;
}
