import "server-only";
import { withTenant, type Tx } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";

/**
 * Which sign-in account belongs to which employee (US-209). The link decides whose
 * requests a person makes and approves, so callers must have checked `employee:manage`
 * and `user:manage`. It points to the membership: removing a member removes the link.
 */

export type LinkError = "not_found" | "account_not_found" | "account_taken";

const label = (u: { displayName: string; email: string }) => `${u.displayName} (${u.email})`;

async function lockTenant(tx: Tx, tenantId: string) {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
}

async function auditLink(
  tx: Tx,
  tenantId: string,
  employeeId: string,
  change: { before: string | null; after: string | null },
  actor: Actor,
) {
  await writeAudit(
    {
      action: "employee.updated",
      tenantId,
      actorUserId: actor.actorUserId,
      entityType: "Employee",
      entityId: employeeId,
      metadata: { before: { account: change.before }, after: { account: change.after } },
      ipAddress: actor.ipAddress,
    },
    tx,
  );
}

/** Link an employee to a member of this organisation, or unlink with `userId: null`. */
export async function linkAccount(
  tenantId: string,
  input: { employeeId: string; userId: string | null },
  actor: Actor,
): Promise<{ ok: true; changed: boolean } | { ok: false; error: LinkError }> {
  return withTenant(tenantId, async (tx) => {
    await lockTenant(tx, tenantId);
    const employee = await tx.employee.findFirst({
      where: { tenantId, id: input.employeeId },
      include: { membership: { include: { user: { select: { email: true } } } } },
    });
    if (!employee) return { ok: false, error: "not_found" } as const;
    const member = input.userId
      ? await tx.membership.findFirst({
          where: { tenantId, userId: input.userId },
          include: {
            user: { select: { email: true } },
            employee: { select: { id: true } },
          },
        })
      : null;
    if (input.userId && !member) return { ok: false, error: "account_not_found" } as const;
    if (member?.employee && member.employee.id !== employee.id)
      return { ok: false, error: "account_taken" } as const;
    if (employee.membershipId === (member?.id ?? null))
      return { ok: true, changed: false } as const;

    await tx.employee.update({
      where: { id: employee.id },
      data: { membershipId: member?.id ?? null },
    });
    await auditLink(
      tx,
      tenantId,
      employee.id,
      { before: employee.membership?.user.email ?? null, after: member?.user.email ?? null },
      actor,
    );
    return { ok: true, changed: true } as const;
  });
}

/** The linked account, and those that can be chosen: not linked to anybody else. */
export async function accountChoices(tenantId: string, employeeId: string) {
  const rows = await withTenant(tenantId, (tx) =>
    tx.membership.findMany({
      where: {
        tenantId,
        OR: [{ employee: { is: null } }, { employee: { is: { id: employeeId } } }],
      },
      select: {
        userId: true,
        status: true,
        employee: { select: { id: true } },
        user: { select: { email: true, displayName: true } },
      },
      orderBy: { user: { displayName: "asc" } },
      take: 2000,
    }),
  );
  const linked = rows.find((m) => m.employee);
  return {
    linked: linked
      ? { userId: linked.userId, name: label(linked.user), canSignIn: linked.status === "ACTIVE" }
      : null,
    options: rows.map((m) => ({ value: m.userId, label: label(m.user), email: m.user.email })),
  };
}

/** Current employees whose work email equals the email of an account nobody is linked to. */
async function matches(tx: Tx, tenantId: string) {
  const members = await tx.membership.findMany({
    where: { tenantId, employee: { is: null } },
    select: { id: true, user: { select: { email: true } } },
  });
  const byEmail = new Map(members.map((m) => [m.user.email.toLowerCase(), m]));
  const employees = await tx.employee.findMany({
    where: {
      tenantId,
      membershipId: null,
      status: { not: "EXITED" },
      workEmail: { in: [...byEmail.keys()] },
    },
    select: { id: true, workEmail: true },
  });
  return employees.map((e) => ({ employeeId: e.id, member: byEmail.get(e.workEmail!)! }));
}

export async function countMatchingAccounts(tenantId: string): Promise<number> {
  return withTenant(tenantId, async (tx) => (await matches(tx, tenantId)).length);
}

/** Link every matching pair; returns how many were linked. */
export async function linkMatchingAccounts(tenantId: string, actor: Actor): Promise<number> {
  return withTenant(
    tenantId,
    async (tx) => {
      await lockTenant(tx, tenantId);
      const found = await matches(tx, tenantId);
      for (const { employeeId, member } of found) {
        await tx.employee.update({ where: { id: employeeId }, data: { membershipId: member.id } });
        await auditLink(
          tx,
          tenantId,
          employeeId,
          { before: null, after: member.user.email },
          actor,
        );
      }
      return found.length;
    },
    { timeout: 60_000 },
  );
}
