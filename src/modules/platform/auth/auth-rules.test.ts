import { describe, expect, it } from "vitest";
import { checkPasswordStrength } from "./password-rules";
import { hashPassword, verifyPassword } from "./password";
import {
  AUTH_POLICY,
  afterFailedSignIn,
  isLocked,
  sessionExpiry,
  sessionState,
  shouldTouchSession,
} from "./policy";
import { generateToken, hashToken } from "./tokens";

const now = new Date("2026-12-15T10:00:00Z");
const minutes = (m: number) => new Date(now.getTime() + m * 60_000);

describe("password rules", () => {
  it("accepts a long, uncommon password", () => {
    expect(checkPasswordStrength("correct horse battery staple", "ann@example.com")).toEqual([]);
  });

  it("rejects short, common, repeated and email-based passwords", () => {
    expect(checkPasswordStrength("short1!")).toContain("too_short");
    expect(checkPasswordStrength("Password1234")).toContain("common");
    expect(checkPasswordStrength("aaaaaaaaaaaaaa")).toContain("common");
    expect(checkPasswordStrength("x".repeat(129))).toContain("too_long");
    expect(checkPasswordStrength("bramman-secure-2026", "bramman@example.com")).toContain(
      "contains_email",
    );
  });
});

describe("password hashing", () => {
  it("stores Argon2id hashes that verify only the right password", async () => {
    const hash = await hashPassword("correct horse battery staple");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hash, "correct horse battery staple")).toBe(true);
    expect(await verifyPassword(hash, "wrong password entirely")).toBe(false);
  });

  it("treats a malformed hash as a failed match instead of throwing", async () => {
    expect(await verifyPassword("not-a-hash", "anything")).toBe(false);
  });
});

describe("tokens", () => {
  it("are unique, URL-safe and stored only as a SHA-256 hash", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashToken(a)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(a)).toBe(hashToken(a));
  });
});

describe("lockout policy", () => {
  it("locks after the maximum number of failures and resets the counter", () => {
    let state = { failedLogins: 0, lockedUntil: null as Date | null };
    for (let i = 1; i < AUTH_POLICY.maxFailedSignIns; i++) {
      state = afterFailedSignIn(state.failedLogins, now);
      expect(state.lockedUntil).toBeNull();
    }
    state = afterFailedSignIn(state.failedLogins, now);
    expect(state.lockedUntil).toEqual(minutes(AUTH_POLICY.lockoutMinutes));
    expect(state.failedLogins).toBe(0);
  });

  it("is locked only until the lock time passes", () => {
    expect(isLocked(minutes(5), now)).toBe(true);
    expect(isLocked(minutes(-1), now)).toBe(false);
    expect(isLocked(null, now)).toBe(false);
  });
});

describe("session policy", () => {
  const base = { expiresAt: sessionExpiry(now), lastSeenAt: now, revokedAt: null };

  it("is active within the idle and absolute limits", () => {
    expect(sessionState(base, minutes(10))).toBe("active");
  });

  it("ends after the idle timeout", () => {
    expect(sessionState(base, minutes(AUTH_POLICY.sessionIdleMinutes + 1))).toBe("idle_expired");
  });

  it("ends at the absolute timeout even when active", () => {
    const later = new Date(base.expiresAt.getTime() + 1);
    expect(sessionState({ ...base, lastSeenAt: later }, later)).toBe("expired");
  });

  it("ends when revoked", () => {
    expect(sessionState({ ...base, revokedAt: now }, minutes(1))).toBe("revoked");
  });

  it("refreshes last-seen at most once a minute", () => {
    expect(shouldTouchSession(now, new Date(now.getTime() + 30_000))).toBe(false);
    expect(shouldTouchSession(now, minutes(2))).toBe(true);
  });
});
