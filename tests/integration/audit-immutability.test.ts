/**
 * The database keeps audit events append-only (migration audit_events_append_only).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
let userId: string;
let tenantId: string;
let eventId: string;

beforeAll(async () => {
  const user = await db.user.create({
    data: { email: `immutable-${RUN}@test.nexora.invalid`, displayName: "Immutable" },
  });
  const tenant = await db.tenant.create({ data: { slug: `immutable-${RUN}`, name: "Immutable" } });
  userId = user.id;
  tenantId = tenant.id;
  const event = await db.auditEvent.create({
    data: { tenantId, actorUserId: userId, action: "test.immutable", metadata: { n: 1 } },
  });
  eventId = event.id;
});

afterAll(async () => {
  await purgeAuditEvents({ action: "test.immutable", entityId: RUN });
  await purgeAuditEvents({ id: eventId });
  await db.tenant.deleteMany({ where: { id: tenantId } });
  await db.user.deleteMany({ where: { id: userId } });
  await disconnect();
});

describe("audit events are append-only", () => {
  it("refuses changes", async () => {
    await expect(
      db.auditEvent.update({ where: { id: eventId }, data: { action: "test.rewritten" } }),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.auditEvent.update({ where: { id: eventId }, data: { metadata: { n: 2 } } }),
    ).rejects.toThrow(/append-only/);
    // Moving an event to another tenant is a change too.
    await expect(
      db.auditEvent.update({ where: { id: eventId }, data: { tenantId: randomUUID() } }),
    ).rejects.toThrow();
  });

  it("refuses deletion and truncation", async () => {
    await expect(db.auditEvent.delete({ where: { id: eventId } })).rejects.toThrow(/append-only/);
    await expect(db.auditEvent.deleteMany({ where: { id: eventId } })).rejects.toThrow(
      /append-only/,
    );
    // Rolled back whatever happens, so this can never empty the log. The application
    // login has no TRUNCATE privilege at all (CR-0010); the trigger is a second guard.
    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRaw`TRUNCATE "AuditEvent"`;
        throw new Error("rollback");
      }),
    ).rejects.toThrow(/permission denied|append-only/);
    expect(await db.auditEvent.count({ where: { id: eventId } })).toBe(1);
  });

  it("keeps the event when its user or tenant is deleted", async () => {
    await db.user.delete({ where: { id: userId } });
    await db.tenant.delete({ where: { id: tenantId } });
    const event = await db.auditEvent.findUniqueOrThrow({ where: { id: eventId } });
    expect(event).toMatchObject({ action: "test.immutable", actorUserId: null, tenantId: null });
  });

  it("allows deletion only inside a maintenance transaction", async () => {
    const extra = await db.auditEvent.create({
      data: { action: "test.immutable", entityId: RUN },
    });
    // The setting does not leak: outside the maintenance transaction deletes still fail.
    await purgeAuditEvents({ id: "00000000-0000-0000-0000-000000000000" });
    await expect(db.auditEvent.delete({ where: { id: extra.id } })).rejects.toThrow(/append-only/);
    await purgeAuditEvents({ id: extra.id });
    expect(await db.auditEvent.count({ where: { id: extra.id } })).toBe(0);
  });
});
