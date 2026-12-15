/**
 * Integration tests for the forgotten-password flow (US-120).
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { hashPassword } from "@/modules/platform/auth/password";
import {
  completePasswordReset,
  requestPasswordReset,
} from "@/modules/platform/auth/password-reset";
import {
  completePasswordSetup,
  describePasswordLink,
  getSessionByToken,
  issuePasswordLink,
  signIn,
} from "@/modules/platform/auth/service";
import { purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const OLD = "the old passphrase for tests";
const NEW = "a brand new passphrase 2026";
const client = { ipAddress: "203.0.113.40", userAgent: "vitest" };

async function makeUser(
  name: string,
  status: "ACTIVE" | "INVITED" | "DISABLED" | "LOCKED" = "ACTIVE",
) {
  return db.user.create({
    data: {
      email: email(name),
      displayName: name,
      status,
      passwordHash: status === "INVITED" ? null : await hashPassword(OLD),
    },
  });
}

const unused = (userId: string, purpose: "PASSWORD_SETUP" | "PASSWORD_RESET") =>
  db.authToken.count({ where: { userId, purpose, usedAt: null } });

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const ids = users.map((u) => u.id);
  await purgeAuditEvents({ OR: [{ actorUserId: { in: ids } }, { entityId: { in: ids } }] });
  await purgeAuditEvents({
    metadata: { path: ["email"], string_ends_with: `-${RUN}@${DOMAIN}` },
  });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
});

describe("request a reset link", () => {
  it("sends an active account a 1-hour reset link, replacing older ones", async () => {
    const user = await makeUser("active");
    const now = new Date();
    expect(
      await requestPasswordReset({ email: email("active").toUpperCase(), ipAddress: null }, now),
    ).toBe("sent_reset");
    expect(await requestPasswordReset({ email: email("active"), ipAddress: null }, now)).toBe(
      "sent_reset",
    );
    expect(await unused(user.id, "PASSWORD_RESET")).toBe(1);

    const token = await db.authToken.findFirstOrThrow({
      where: { userId: user.id, purpose: "PASSWORD_RESET", usedAt: null },
    });
    expect(token.expiresAt.getTime() - token.createdAt.getTime()).toBe(60 * 60_000);
  });

  it("sends an invited person a set-up link instead", async () => {
    const user = await makeUser("invited", "INVITED");
    expect(await requestPasswordReset({ email: email("invited"), ipAddress: null })).toBe(
      "sent_setup",
    );
    expect(await unused(user.id, "PASSWORD_SETUP")).toBe(1);
    expect(await unused(user.id, "PASSWORD_RESET")).toBe(0);
  });

  it("sends nothing for unknown, disabled or locked accounts, and records each request", async () => {
    const disabled = await makeUser("disabled", "DISABLED");
    const locked = await makeUser("locked", "LOCKED");
    expect(await requestPasswordReset({ email: email("nobody"), ipAddress: null })).toBe(
      "unknown_email",
    );
    expect(await requestPasswordReset({ email: email("disabled"), ipAddress: null })).toBe(
      "not_allowed",
    );
    expect(await requestPasswordReset({ email: email("locked"), ipAddress: null })).toBe(
      "not_allowed",
    );
    expect(await db.authToken.count({ where: { userId: { in: [disabled.id, locked.id] } } })).toBe(
      0,
    );

    const logged = await db.auditEvent.findMany({
      where: {
        action: "auth.password_reset_requested",
        metadata: { path: ["email"], equals: email("nobody") },
      },
    });
    expect(logged.map((e) => (e.metadata as { outcome: string }).outcome)).toEqual([
      "unknown_email",
    ]);
  });

  it("emails at most 3 links per account per hour", async () => {
    await makeUser("busy");
    const now = new Date();
    const outcomes = [];
    for (let i = 0; i < 5; i++) {
      outcomes.push(await requestPasswordReset({ email: email("busy"), ipAddress: null }, now));
    }
    expect(outcomes).toEqual([
      "sent_reset",
      "sent_reset",
      "sent_reset",
      "rate_limited",
      "rate_limited",
    ]);

    const later = new Date(now.getTime() + 61 * 60_000);
    expect(await requestPasswordReset({ email: email("busy"), ipAddress: null }, later)).toBe(
      "sent_reset",
    );
  });
});

describe("use a reset link", () => {
  it("changes the password, ends sessions, clears lockout and voids other links", async () => {
    const user = await makeUser("reset");
    const signedIn = await signIn({ email: email("reset"), password: OLD, ...client });
    if (!signedIn.ok) throw new Error("sign-in failed");
    await db.user.update({
      where: { id: user.id },
      data: { failedLogins: 4, lockedUntil: new Date(Date.now() + 10 * 60_000) },
    });
    await issuePasswordLink(user.id, "PASSWORD_SETUP");
    const token = await issuePasswordLink(user.id, "PASSWORD_RESET");

    expect(await describePasswordLink(token, "PASSWORD_RESET")).toEqual({ email: email("reset") });
    expect(await completePasswordReset({ token, password: NEW, ipAddress: null })).toEqual({
      ok: true,
      userId: user.id,
    });

    expect(await getSessionByToken(signedIn.sessionToken)).toBeNull();
    const after = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after).toMatchObject({ status: "ACTIVE", failedLogins: 0, lockedUntil: null });
    expect(await db.authToken.count({ where: { userId: user.id, usedAt: null } })).toBe(0);

    expect((await signIn({ email: email("reset"), password: OLD, ...client })).ok).toBe(false);
    expect((await signIn({ email: email("reset"), password: NEW, ...client })).ok).toBe(true);
    expect(
      await db.auditEvent.count({ where: { action: "auth.password_reset", actorUserId: user.id } }),
    ).toBe(1);

    // Single use.
    expect(await completePasswordReset({ token, password: NEW + "!", ipAddress: null })).toEqual({
      ok: false,
      reason: "invalid_link",
    });
  });

  it("rejects weak passwords without using up the link", async () => {
    const user = await makeUser("weak");
    const token = await issuePasswordLink(user.id, "PASSWORD_RESET");
    const weak = await completePasswordReset({ token, password: "short", ipAddress: null });
    expect(weak).toMatchObject({ ok: false, reason: "weak_password" });
    expect(await describePasswordLink(token, "PASSWORD_RESET")).not.toBeNull();
  });

  it("expires after 1 hour, and set-up and reset links are not interchangeable", async () => {
    const user = await makeUser("expiry");
    const now = new Date();
    const reset = await issuePasswordLink(user.id, "PASSWORD_RESET", now);
    expect(
      await describePasswordLink(reset, "PASSWORD_RESET", new Date(now.getTime() + 59 * 60_000)),
    ).not.toBeNull();
    expect(
      await describePasswordLink(reset, "PASSWORD_RESET", new Date(now.getTime() + 61 * 60_000)),
    ).toBeNull();

    expect(await describePasswordLink(reset, "PASSWORD_SETUP", now)).toBeNull();
    expect(
      (await completePasswordSetup({ token: reset, password: NEW, ipAddress: null }, now)).ok,
    ).toBe(false);

    const setup = await issuePasswordLink(user.id, "PASSWORD_SETUP", now);
    expect(await describePasswordLink(setup, "PASSWORD_RESET", now)).toBeNull();
  });

  it("does not work for a locked or disabled account", async () => {
    const user = await makeUser("blocked");
    const token = await issuePasswordLink(user.id, "PASSWORD_RESET");
    await db.user.update({ where: { id: user.id }, data: { status: "DISABLED" } });
    expect(await completePasswordReset({ token, password: NEW, ipAddress: null })).toEqual({
      ok: false,
      reason: "invalid_link",
    });
  });
});
