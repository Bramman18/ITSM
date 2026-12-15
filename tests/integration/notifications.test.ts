/**
 * In-app notifications (US-116).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withTenant } from "@/server/db";
import { completePasswordSetup, issuePasswordSetup } from "@/modules/platform/auth/service";
import { endMemberSessions } from "@/modules/platform/auth/sessions";
import {
  countUnread,
  listNotifications,
  markAllRead,
  notify,
  openNotification,
} from "@/modules/platform/notifications/service";
import { createTenant } from "@/modules/platform/tenants/service";
import { changeMember, inviteUser, setMemberRoles } from "@/modules/platform/users/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

let tenantId: string;
let otherTenantId: string;
let platformId: string;
let adminId: string;
let admin: { actorUserId: string; ipAddress: string | null };

async function makeTenant(name: string) {
  const result = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    { actorUserId: platformId, ipAddress: null },
  );
  if (!result.ok) throw new Error("tenant not created");
  return result.tenantId;
}

async function activate(userId: string) {
  const token = await issuePasswordSetup(userId);
  const done = await completePasswordSetup({
    token,
    password: "correct horse battery staple",
    ipAddress: null,
  });
  expect(done.ok).toBe(true);
}

const titles = async (userId: string, tenant = tenantId) =>
  (await listNotifications(tenant, userId)).map((n) => n.title);

beforeAll(async () => {
  platformId = (
    await db.user.create({
      data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
    })
  ).id;
  tenantId = await makeTenant("notes");
  otherTenantId = await makeTenant("notes-other");
  adminId = (await db.user.findUniqueOrThrow({ where: { email: email("notes-admin") } })).id;
  await activate(adminId);
  admin = { actorUserId: adminId, ipAddress: null };
});

afterAll(async () => {
  const tenants = await db.tenant.findMany({ where: { slug: { endsWith: `-${RUN}` } } });
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const userIds = users.map((u) => u.id);
  await purgeAuditEvents({
    OR: [
      { tenantId: { in: tenants.map((t) => t.id) } },
      { actorUserId: { in: userIds } },
      { entityId: { in: userIds } },
    ],
  });
  await db.tenant.deleteMany({ where: { id: { in: tenants.map((t) => t.id) } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await disconnect();
});

describe("what people are notified about (US-116)", () => {
  it("tells a new tenant's administrator they were added", async () => {
    expect(await titles(adminId)).toEqual([`You were added to notes ${RUN}`]);
    const [n] = await listNotifications(tenantId, adminId);
    expect(n).toMatchObject({ actorName: "Platform", read: false, link: "/app/people" });
  });

  it("tells people about invitations, role changes, restored access and sign-outs", async () => {
    const invited = await inviteUser(
      { tenantId, email: email("nina"), displayName: "Nina", roleKeys: ["employee"] },
      admin,
    );
    if (!invited.ok) throw new Error(invited.error);
    const nina = invited.userId;
    await activate(nina);

    expect(
      await setMemberRoles({ tenantId, userId: nina, roleKeys: ["employee", "manager"] }, admin),
    ).toEqual({ ok: true, changed: true });
    expect(
      await changeMember({ tenantId, userId: nina, change: "suspend", reason: "Leave" }, admin),
    ).toEqual({ ok: true });
    expect(
      await changeMember({ tenantId, userId: nina, change: "reactivate", reason: "Back" }, admin),
    ).toEqual({ ok: true });
    await db.session.create({
      data: {
        userId: nina,
        tenantId,
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    expect(await endMemberSessions({ tenantId, userId: nina }, admin)).toEqual({
      ok: true,
      ended: 1,
    });

    const list = await listNotifications(tenantId, nina);
    // Compared as a set: events in the same millisecond may list in either order.
    expect(list.map((n) => `${n.type}: ${n.title}`).sort()).toEqual(
      [
        `user.sessions_ended: You were signed out of notes ${RUN}`,
        "user.reactivated: Your access was restored",
        "role.assignment_changed: Your roles changed",
        `user.invited: You were added to notes ${RUN}`,
      ].sort(),
    );
    expect(list.find((n) => n.type === "role.assignment_changed")?.body).toBe(
      "Now: Employee, Manager. Before: Employee.",
    );
    expect(list.every((n) => n.actorName === "notes Admin")).toBe(true);
    expect(await countUnread(tenantId, nina)).toBe(4);
    // Suspension itself sends nothing: the person cannot open the organisation then.
    expect(list.some((n) => n.type === "user.suspended")).toBe(false);
    // The administrator who did all this was not notified about it.
    expect(await titles(adminId)).toEqual([`You were added to notes ${RUN}`]);
  });

  it("never notifies people about their own actions", async () => {
    const created = await withTenant(tenantId, (tx) =>
      notify(
        {
          tenantId,
          recipientUserIds: [adminId, adminId],
          actorUserId: adminId,
          type: "test",
          title: "Self",
        },
        tx,
      ),
    );
    expect(created).toBe(0);
  });

  it("leaves nothing behind when the change fails", async () => {
    await expect(
      withTenant(tenantId, async (tx) => {
        await notify(
          {
            tenantId,
            recipientUserIds: [adminId],
            actorUserId: null,
            type: "test",
            title: `Rolled back ${RUN}`,
          },
          tx,
        );
        throw new Error("the change failed");
      }),
    ).rejects.toThrow("the change failed");
    expect(await titles(adminId)).not.toContain(`Rolled back ${RUN}`);
  });

  it("refuses links outside the application", async () => {
    await expect(
      withTenant(tenantId, (tx) =>
        notify(
          {
            tenantId,
            recipientUserIds: [adminId],
            actorUserId: null,
            type: "test",
            title: "Phish",
            link: "https://evil.example",
          },
          tx,
        ),
      ),
    ).rejects.toThrow(/application paths/);
  });
});

describe("who can see a notification (US-116)", () => {
  it("only its recipient, only in its organisation", async () => {
    const nina = (await db.user.findUniqueOrThrow({ where: { email: email("nina") } })).id;
    const first = (await listNotifications(tenantId, nina))[0];

    // Another person cannot open it, even with the id.
    expect(await openNotification({ tenantId, userId: adminId, notificationId: first.id })).toEqual(
      { ok: false },
    );
    // The same person, working in another organisation, cannot reach it either.
    expect(
      await openNotification({ tenantId: otherTenantId, userId: nina, notificationId: first.id }),
    ).toEqual({ ok: false });
    expect(await listNotifications(otherTenantId, nina)).toEqual([]);
    expect(await countUnread(tenantId, nina)).toBe(4);

    // A context for another tenant cannot write into this one (Row-Level Security).
    await expect(
      withTenant(otherTenantId, (tx) =>
        notify(
          {
            tenantId,
            recipientUserIds: [nina],
            actorUserId: null,
            type: "test",
            title: "Cross",
          },
          tx,
        ),
      ),
    ).rejects.toThrow();
  });

  it("opening marks it read and returns its page; mark all read touches only mine", async () => {
    const nina = (await db.user.findUniqueOrThrow({ where: { email: email("nina") } })).id;
    const signedOut = (await listNotifications(tenantId, nina)).find(
      (n) => n.type === "user.sessions_ended",
    )!;
    expect(
      await openNotification({ tenantId, userId: nina, notificationId: signedOut.id }),
    ).toEqual({ ok: true, link: "/app/account/sessions" });
    expect(await countUnread(tenantId, nina)).toBe(3);
    expect((await listNotifications(tenantId, nina)).find((n) => n.id === signedOut.id)?.read).toBe(
      true,
    );

    const adminUnread = await countUnread(tenantId, adminId);
    expect(await markAllRead(tenantId, nina)).toBe(3);
    expect(await countUnread(tenantId, nina)).toBe(0);
    expect(await countUnread(tenantId, adminId)).toBe(adminUnread);
  });
});
