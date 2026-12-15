/**
 * Integration tests for the audit log viewer (US-115).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import {
  AUDIT_MAX_PAGE,
  AUDIT_PAGE_SIZE,
  SYSTEM_ACTOR,
  auditFilterOptions,
  searchAuditEvents,
} from "@/modules/platform/audit/query";
import { purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";

let tenantId: string;
let otherTenantId: string;
let aliceId: string;
let bobId: string;

const at = (iso: string) => new Date(iso);

beforeAll(async () => {
  const [t1, t2] = await Promise.all([
    db.tenant.create({ data: { slug: `audit-${RUN}`, name: `Audit ${RUN}` } }),
    db.tenant.create({ data: { slug: `auditother-${RUN}`, name: `Audit other ${RUN}` } }),
  ]);
  tenantId = t1.id;
  otherTenantId = t2.id;
  const [alice, bob] = await Promise.all([
    db.user.create({ data: { email: `alice-${RUN}@${DOMAIN}`, displayName: "Alice" } }),
    db.user.create({ data: { email: `bob-${RUN}@${DOMAIN}`, displayName: "Bob" } }),
  ]);
  aliceId = alice.id;
  bobId = bob.id;

  const deptId = randomUUID();
  await db.auditEvent.createMany({
    data: [
      {
        tenantId,
        actorUserId: aliceId,
        action: "auth.sign_in",
        createdAt: at("2026-12-01T08:00:00Z"),
      },
      {
        tenantId,
        actorUserId: aliceId,
        action: "department.created",
        entityType: "Department",
        entityId: deptId,
        metadata: { after: { name: "Finance" } },
        createdAt: at("2026-12-02T23:59:59Z"),
      },
      {
        tenantId,
        actorUserId: bobId,
        action: "department.updated",
        entityType: "Department",
        entityId: deptId,
        createdAt: at("2026-12-03T00:00:00Z"),
      },
      {
        tenantId,
        actorUserId: null,
        action: "auth.sign_in_failed",
        createdAt: at("2026-12-04T10:00:00Z"),
      },
      // Another tenant's event must never show up.
      {
        tenantId: otherTenantId,
        actorUserId: bobId,
        action: "auth.sign_in",
        createdAt: at("2026-12-02T12:00:00Z"),
      },
    ],
  });
});

afterAll(async () => {
  await purgeAuditEvents({ tenantId: { in: [tenantId, otherTenantId] } });
  await db.tenant.deleteMany({ where: { id: { in: [tenantId, otherTenantId] } } });
  await db.user.deleteMany({ where: { id: { in: [aliceId, bobId] } } });
  await db.$disconnect();
});

const actions = async (filters: Parameters<typeof searchAuditEvents>[1], page?: number) =>
  (await searchAuditEvents(tenantId, filters, page)).events.map((e) => e.action);

describe("audit log search (US-115)", () => {
  it("lists only this tenant's events, newest first, with the actor", async () => {
    const result = await searchAuditEvents(tenantId, {});
    expect(result.events.map((e) => e.action)).toEqual([
      "auth.sign_in_failed",
      "department.updated",
      "department.created",
      "auth.sign_in",
    ]);
    expect(result.events[1].actor).toEqual({ email: `bob-${RUN}@${DOMAIN}`, name: "Bob" });
    expect(result.events[0].actor).toBeNull();
    expect(result.hasOlder).toBe(false);
  });

  it("filters by whole UTC days, both ends included", async () => {
    expect(await actions({ from: "2026-12-02", to: "2026-12-02" })).toEqual(["department.created"]);
    expect(await actions({ from: "2026-12-03" })).toEqual([
      "auth.sign_in_failed",
      "department.updated",
    ]);
    expect(await actions({ to: "2026-12-01" })).toEqual(["auth.sign_in"]);
  });

  it("filters by person, including system actions", async () => {
    expect(await actions({ actor: bobId })).toEqual(["department.updated"]);
    expect(await actions({ actor: SYSTEM_ACTOR })).toEqual(["auth.sign_in_failed"]);
  });

  it("filters by exact action or a whole area", async () => {
    expect(await actions({ action: "auth.sign_in" })).toEqual(["auth.sign_in"]);
    expect(await actions({ action: "auth.*" })).toEqual(["auth.sign_in_failed", "auth.sign_in"]);
  });

  it("filters by record type and record", async () => {
    const [first] = (await searchAuditEvents(tenantId, { entityType: "Department" })).events;
    expect(await actions({ entityType: "Department", entityId: first.entityId! })).toEqual([
      "department.updated",
      "department.created",
    ]);
  });

  it("pages through results", async () => {
    const extra = Array.from({ length: AUDIT_PAGE_SIZE }, (_, i) => ({
      tenantId,
      actorUserId: aliceId,
      action: "test.bulk",
      createdAt: new Date(Date.UTC(2026, 10, 1, 0, i)),
    }));
    await db.auditEvent.createMany({ data: extra });

    const page1 = await searchAuditEvents(tenantId, {}, 1);
    expect(page1.events).toHaveLength(AUDIT_PAGE_SIZE);
    expect(page1.hasOlder).toBe(true);
    const page2 = await searchAuditEvents(tenantId, {}, 2);
    expect(page2.events).toHaveLength(4);
    expect(page2.hasOlder).toBe(false);
    expect(new Set([...page1.events, ...page2.events].map((e) => e.id)).size).toBe(
      AUDIT_PAGE_SIZE + 4,
    );
    expect((await searchAuditEvents(tenantId, {}, 10_000)).page).toBe(AUDIT_MAX_PAGE);
  });

  it("offers filter values from this tenant's log only", async () => {
    const options = await auditFilterOptions(tenantId);
    expect(options.actions).toEqual([
      "auth.sign_in",
      "auth.sign_in_failed",
      "department.created",
      "department.updated",
      "test.bulk",
    ]);
    expect(options.entityTypes).toEqual(["Department"]);
    expect(options.actors.map((a) => a.displayName)).toEqual(["Alice", "Bob"]);
    expect(options.hasSystemEvents).toBe(true);

    const other = await auditFilterOptions(otherTenantId);
    expect(other.actions).toEqual(["auth.sign_in"]);
    expect(other.hasSystemEvents).toBe(false);
  });
});
