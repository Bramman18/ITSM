import "server-only";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { tenantSwitches } from "@/modules/platform/features/service";
import { withTenant, type Tx } from "@/server/db";
import { READY_MADE, TemplateTasks, type ChecklistKind, type TemplateTask } from "./rules";

/**
 * The tasks a new checklist starts with (US-221): the organisation's own, or the
 * ready-made ones. Callers must have checked `employee:manage`. Running checklists hold
 * copies, so a change here never touches them.
 */

async function stored(tx: Tx, tenantId: string, kind: ChecklistKind) {
  const row = await tx.checklistTemplate.findUnique({
    where: { tenantId_kind: { tenantId, kind } },
  });
  return row ? TemplateTasks.parse(row.tasks) : null;
}

export async function tasksFor(
  tx: Tx,
  tenantId: string,
  kind: ChecklistKind,
): Promise<readonly TemplateTask[]> {
  const own = (await tenantSwitches(tx, tenantId)).has("employees.own_checklists")
    ? await stored(tx, tenantId, kind)
    : null;
  return own ?? READY_MADE[kind];
}

export async function getTemplate(tenantId: string, kind: ChecklistKind) {
  const own = await withTenant(tenantId, (tx) => stored(tx, tenantId, kind));
  return { tasks: [...(own ?? READY_MADE[kind])], own: own !== null };
}

/** Save the organisation's own tasks; null goes back to the ready-made ones. */
export async function saveTemplate(
  tenantId: string,
  kind: ChecklistKind,
  tasks: TemplateTask[] | null,
  actor: Actor,
): Promise<{ ok: boolean }> {
  return withTenant(tenantId, async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
    if (!(await tenantSwitches(tx, tenantId)).has("employees.own_checklists")) return { ok: false };
    const before = await stored(tx, tenantId, kind);
    if (JSON.stringify(before) === JSON.stringify(tasks)) return { ok: true };
    if (tasks)
      await tx.checklistTemplate.upsert({
        where: { tenantId_kind: { tenantId, kind } },
        update: { tasks },
        create: { tenantId, kind, tasks },
      });
    else await tx.checklistTemplate.deleteMany({ where: { tenantId, kind } });
    const titles = (list: readonly TemplateTask[] | null) =>
      (list ?? READY_MADE[kind]).map((x) => `${x.title} (${x.team}, ${x.days} days)`);
    await writeAudit(
      {
        action: "checklist.template_changed",
        tenantId,
        actorUserId: actor.actorUserId,
        entityType: "ChecklistTemplate",
        metadata: { checklist: kind, before: titles(before), after: titles(tasks) },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    return { ok: true };
  });
}
