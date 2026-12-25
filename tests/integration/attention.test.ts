/** What the home page asks a person to look at (US-125). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { attentionFor } from "@/app/app/attention";
import type { CurrentUser } from "@/modules/platform/auth/current";
import { addDays } from "@/modules/platform/dates";
import { ALL_SWITCHES } from "@/modules/platform/features/catalogue";
import { PERMISSIONS } from "@/modules/platform/rbac/catalogue";
import { createTenant } from "@/modules/platform/tenants/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const email = (name: string) => `${name}-${RUN}@test.nexora.invalid`;
const NOW = new Date();
let platformId: string;
let tenantId: string;
let user: CurrentUser;

beforeAll(async () => {
  const p = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  platformId = p.id;
  const r = await createTenant(
    {
      name: `att ${RUN}`,
      slug: `att-${RUN}`,
      organisationName: `att ${RUN}`,
      adminName: "Admin",
      adminEmail: email("admin"),
    },
    { actorUserId: p.id, ipAddress: null },
  );
  if (!r.ok) throw new Error("tenant not created");
  tenantId = r.tenantId;
  const admin = await db.user.update({
    where: { email: email("admin") },
    data: { status: "ACTIVE" },
  });
  await db.membership.updateMany({ where: { userId: admin.id }, data: { status: "ACTIVE" } });
  user = {
    sessionId: randomUUID(),
    userId: admin.id,
    email: admin.email,
    displayName: "Admin",
    isPlatformAdmin: false,
    tenant: { id: tenantId, name: "att", slug: "att" },
    roles: [],
    permissions: Object.keys(PERMISSIONS),
    features: new Set(ALL_SWITCHES),
  };
}, 60_000);

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { contains: RUN } } });
  const ids = users.map((u) => u.id);
  await purgeAuditEvents({ OR: [{ tenantId }, { actorUserId: { in: [...ids, platformId] } }] });
  await db.tenant.deleteMany({ where: { id: tenantId } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await disconnect();
});

const texts = async (over: Partial<CurrentUser> = {}) =>
  (await attentionFor({ ...user, ...over }, NOW)).map((a) => a.text);

describe("needs your attention (US-125)", () => {
  it("is empty when nothing waits", async () => {
    expect(await texts()).toEqual([]);
  });

  it("counts what waits, urgent things first, and only what the person may see", async () => {
    const org = await db.organisation.findFirstOrThrow({ where: { tenantId } });
    const base = { tenantId, organisationId: org.id };
    const person = (n: string, left: boolean) =>
      db.employee.create({
        data: {
          ...base,
          employeeNumber: n,
          firstName: n,
          lastName: "Test",
          startDate: new Date("2020-01-01"),
          ...(left ? { status: "EXITED", exitDate: new Date("2025-01-01") } : {}),
        },
      });
    const here = await person("here", false);
    const other = await person("other", false);
    const gone = await person("gone", true);
    const app = await db.application.create({ data: { ...base, name: "App" } });
    await db.accessRequest.createMany({
      data: [
        { employeeId: here.id, status: "PENDING", currentKind: "MANAGER" },
        { employeeId: other.id, status: "APPROVED", provisioning: "TO_DO" },
        { employeeId: gone.id, status: "APPROVED", provisioning: "PROVIDED" },
      ].map((r) => ({ tenantId, applicationId: app.id, reason: "test", ...r })) as never,
    });
    await db.asset.create({
      data: {
        ...base,
        tag: "LT-1",
        category: "LAPTOP",
        status: "IN_USE",
        assignments: {
          create: { tenantId, employeeId: gone.id, fromDate: new Date("2024-01-01") },
        },
      },
    });
    await db.licence.create({
      data: {
        tenantId,
        applicationId: app.id,
        name: "Plan",
        type: "SUBSCRIPTION",
        seats: 1,
        endDate: addDays(NOW, 10),
        assignments: {
          create: [here, gone].map((e) => ({ tenantId, employeeId: e.id })),
        },
      },
    });

    expect(await texts()).toEqual([
      "1 access to remove",
      "1 piece of equipment is with somebody who left",
      "1 licence is used more than you bought",
      "1 request to approve",
      "1 approved request: give the access",
      "1 licence ends within 60 days",
    ]);
    expect(await texts({ permissions: ["application:read", "asset:read"] })).toEqual([]);
    expect(await texts({ tenant: null })).toEqual([]);
    const without = new Set(ALL_SWITCHES.filter((k) => !k.startsWith("assets")));
    expect(await texts({ features: without })).toHaveLength(3);
  });
});
