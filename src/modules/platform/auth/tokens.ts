import { createHash, randomBytes } from "node:crypto";

/** A random, URL-safe secret with 256 bits of entropy. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Tokens are high-entropy random values, so a fast SHA-256 hash is sufficient
 * (no salt or slow hash needed). Only the hash is stored in the database.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
