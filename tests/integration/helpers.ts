import type { Prisma } from "@/generated/prisma/client";
import { db, systemDb } from "@/server/db";

/**
 * Test fixtures and clean-up span several tenants, so they use the system view
 * (`systemDb`, Row-Level Security bypass). The code under test uses its normal
 * clients, so the tests still run it under Row-Level Security.
 */
export const fixtures = systemDb;

/**
 * Remove audit events created by a test. The database refuses to change or delete
 * audit events (migration `audit_events_append_only`) unless the transaction sets
 * `nexora.audit_maintenance`, which only maintenance code and test clean-up do.
 */
export async function purgeAuditEvents(where: Prisma.AuditEventWhereInput): Promise<void> {
  await systemDb.$transaction([
    systemDb.$executeRaw`SELECT set_config('nexora.audit_maintenance', 'on', true)`,
    systemDb.auditEvent.deleteMany({ where }),
  ]);
}

/** Close both connection pools at the end of a test file. */
export async function disconnect(): Promise<void> {
  await Promise.all([db.$disconnect(), systemDb.$disconnect()]);
}
