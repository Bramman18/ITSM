/**
 * Authentication policy values and the pure rules that use them.
 * Kept free of I/O so they can be unit tested directly.
 */
export const AUTH_POLICY = {
  maxFailedSignIns: 5,
  lockoutMinutes: 15,
  sessionIdleMinutes: 30,
  sessionAbsoluteHours: 12,
  /** Avoid a database write on every request: refresh "last seen" at most this often. */
  sessionTouchIntervalSeconds: 60,
  setupLinkValidDays: 7,
  resetLinkValidMinutes: 60,
  /** Reset emails per account per hour; further requests are silently ignored. */
  resetEmailsPerHour: 3,
} as const;

const MINUTE = 60_000;

export function isLocked(lockedUntil: Date | null, now: Date): boolean {
  return lockedUntil !== null && lockedUntil > now;
}

/** State to store after a failed password attempt. */
export function afterFailedSignIn(
  failedLogins: number,
  now: Date,
): { failedLogins: number; lockedUntil: Date | null } {
  const next = failedLogins + 1;
  if (next >= AUTH_POLICY.maxFailedSignIns) {
    // Lock, and reset the counter so the user gets a full set of attempts afterwards.
    return {
      failedLogins: 0,
      lockedUntil: new Date(now.getTime() + AUTH_POLICY.lockoutMinutes * MINUTE),
    };
  }
  return { failedLogins: next, lockedUntil: null };
}

export function sessionExpiry(createdAt: Date): Date {
  return new Date(createdAt.getTime() + AUTH_POLICY.sessionAbsoluteHours * 60 * MINUTE);
}

export type SessionState = "active" | "idle_expired" | "expired" | "revoked";

export function sessionState(
  s: { expiresAt: Date; lastSeenAt: Date; revokedAt: Date | null },
  now: Date,
): SessionState {
  if (s.revokedAt) return "revoked";
  if (s.expiresAt <= now) return "expired";
  if (now.getTime() - s.lastSeenAt.getTime() > AUTH_POLICY.sessionIdleMinutes * MINUTE) {
    return "idle_expired";
  }
  return "active";
}

export function shouldTouchSession(lastSeenAt: Date, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() > AUTH_POLICY.sessionTouchIntervalSeconds * 1000;
}
