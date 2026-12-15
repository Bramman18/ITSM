import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

/**
 * Remove audit events created by a test. The database refuses to change or delete
 * audit events (migration `audit_events_append_only`) unless the transaction sets
 * `nexora.audit_maintenance`, which only maintenance code and test clean-up do.
 */
export async function purgeAuditEvents(where: Prisma.AuditEventWhereInput): Promise<void> {
  await db.$transaction([
    db.$executeRaw`SELECT set_config('nexora.audit_maintenance', 'on', true)`,
    db.auditEvent.deleteMany({ where }),
  ]);
}
