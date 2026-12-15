/**
 * Seeing and ending sessions (US-110).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  countMemberSessions,
  endMemberSessions,
  endMyOtherSessions,
  endMySession,
  listMySessions,
} from "@/modules/platform/auth/sessions";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const HOUR = 3_600_000;

let a: string;
let b: string;
let me: string;
let someoneElse: string;
let adminA: string;
const ids: Record<string, string> = {};

async function user(name: string) {
  const u = await db.user.create({
    data: { email: `${name}-${RUN}@${DOMAIN}`, displayName: name, status: "ACTIVE" },
  });
  return u.id;
}

async function session(
  name: string,
  userId: string,
  tenantId: string | null,
  extra: { revokedAt?: Date; expiresAt?: Date; lastSeenAt?: Date } = {},
) {
  const s = await db.session.create({
    data: {
      userId,
      tenantId,
      tokenHash: randomUUID(),
      userAgent: CHROME,
      ipAddress: "203.0.113.50",
      expiresAt: new Date(Date.now() + HOUR),
      ...extra,
    },
  });
  ids[name] = s.id;
}

const isOpen = async (name: string) =>
  (await db.session.findUniqueOrThrow({ where: { id: ids[name] } })).revokedAt === null;

beforeAll(async () => {
  a = (await db.tenant.create({ data: { slug: `sess-a-${RUN}`, name: `Alpha ${RUN}` } })).id;
  b = (await db.tenant.create({ data: { slug: `sess-b-${RUN}`, name: `Beta ${RUN}` } })).id;
  me = await user("me");
  someoneElse = await user("else");
  adminA = await user("admin-a");
  for (const [tenantId, userId] of [
    [a, me],
    [b, me],
    [a, adminA],
    [b, someoneElse],
  ]) {
    await db.membership.create({ data: { tenantId, userId, status: "ACTIVE" } });
  }
  await session("current", me, a);
  await session("otherA", me, a);
  await session("otherB", me, b);
  await session("choosing", me, null);
  await session("expired", me, a, { expiresAt: new Date(Date.now() - 1000) });
  await session("idle", me, a, { lastSeenAt: new Date(Date.now() - 2 * HOUR) });
  await session("revoked", me, a, { revokedAt: new Date() });
  await session("theirs", someoneElse, b);
});

afterAll(async () => {
  await purgeAuditEvents({
    OR: [{ tenantId: { in: [a, b] } }, { actorUserId: { in: [me, someoneElse, adminA] } }],
  });
  await db.tenant.deleteMany({ where: { id: { in: [a, b] } } });
  await db.user.deleteMany({ where: { id: { in: [me, someoneElse, adminA] } } });
  await disconnect();
});

describe("my sessions (US-110)", () => {
  it("lists only my open sessions, the current one first", async () => {
    const list = await listMySessions(me, ids.current);
    expect(list.map((s) => s.id).sort()).toEqual(
      [ids.current, ids.otherA, ids.otherB, ids.choosing].sort(),
    );
    expect(list[0]).toMatchObject({
      id: ids.current,
      current: true,
      device: "Chrome 140 on Windows",
      ipAddress: "203.0.113.50",
      organisation: `Alpha ${RUN}`,
    });
    expect(list.find((s) => s.id === ids.otherB)?.organisation).toBe(`Beta ${RUN}`);
    expect(list.find((s) => s.id === ids.choosing)?.organisation).toBeNull();
  });

  it("ends one other session, never the current one or someone else's", async () => {
    const base = { userId: me, currentSessionId: ids.current, tenantId: a };
    expect(await endMySession({ ...base, sessionId: ids.current }, null)).toEqual({ ok: false });
    expect(await endMySession({ ...base, sessionId: ids.theirs }, null)).toEqual({ ok: false });
    expect(await endMySession({ ...base, sessionId: ids.revoked }, null)).toEqual({ ok: false });
    expect(await isOpen("theirs")).toBe(true);

    expect(await endMySession({ ...base, sessionId: ids.otherA }, "203.0.113.51")).toEqual({
      ok: true,
    });
    expect(await isOpen("otherA")).toBe(false);
    expect(await isOpen("current")).toBe(true);
    const audit = await db.auditEvent.findFirstOrThrow({
      where: { action: "auth.session_ended", entityId: ids.otherA },
    });
    expect(audit).toMatchObject({ actorUserId: me, tenantId: a, ipAddress: "203.0.113.51" });
  });

  it("ends all other sessions and keeps the current one", async () => {
    const result = await endMyOtherSessions(
      { userId: me, currentSessionId: ids.current, tenantId: a },
      null,
    );
    expect(result).toEqual({ ended: 2 }); // otherB and choosing; the rest had already ended
    expect(await isOpen("current")).toBe(true);
    expect(await isOpen("otherB")).toBe(false);
    expect(await isOpen("choosing")).toBe(false);
    expect(await isOpen("theirs")).toBe(true);
    const audit = await db.auditEvent.findFirstOrThrow({
      where: { action: "auth.other_sessions_ended", actorUserId: me },
    });
    expect(audit.metadata).toEqual({ sessionsEnded: 2 });
    expect(
      await endMyOtherSessions({ userId: me, currentSessionId: ids.current, tenantId: a }, null),
    ).toEqual({ ended: 0 });
  });
});

describe("an administrator ends a member's sessions (US-110)", () => {
  it("ends only the sessions working in the administrator's organisation", async () => {
    await session("meA2", me, a);
    await session("meB2", me, b);
    await session("meNone2", me, null);
    expect(await countMemberSessions(a, me)).toBe(2); // current and meA2

    const result = await endMemberSessions(
      { tenantId: a, userId: me },
      { actorUserId: adminA, ipAddress: null },
    );
    expect(result).toEqual({ ok: true, ended: 2 });
    expect(await isOpen("current")).toBe(false);
    expect(await isOpen("meA2")).toBe(false);
    expect(await isOpen("meB2")).toBe(true);
    expect(await isOpen("meNone2")).toBe(true);
    expect(await countMemberSessions(a, me)).toBe(0);

    const audit = await db.auditEvent.findFirstOrThrow({
      where: { action: "user.sessions_ended", tenantId: a },
    });
    expect(audit).toMatchObject({
      actorUserId: adminA,
      entityType: "Membership",
      metadata: { email: `me-${RUN}@${DOMAIN}`, sessionsEnded: 2 },
    });
  });

  it("refuses yourself and people outside the organisation", async () => {
    const admin = { actorUserId: adminA, ipAddress: null };
    expect(await endMemberSessions({ tenantId: a, userId: adminA }, admin)).toEqual({
      ok: false,
      error: "self",
    });
    expect(await endMemberSessions({ tenantId: a, userId: someoneElse }, admin)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await isOpen("theirs")).toBe(true);
    expect(await countMemberSessions(a, someoneElse)).toBe(0);
  });
});
