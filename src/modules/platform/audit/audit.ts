import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

/** Who performed an action, for audit records. */
export interface Actor {
  actorUserId: string;
  ipAddress: string | null;
}

export interface AuditInput {
  action: string;
  tenantId?: string | null;
  actorUserId?: string | null;
  entityType?: string;
  entityId?: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

/**
 * Append an audit event. Pass a transaction client to record the event
 * atomically with the change it describes.
 *
 * Uses a plain INSERT without reading the row back: events may be written for a
 * tenant before a tenant context exists (sign-in, denied access), and Row-Level
 * Security only lets a context read its own tenant's events.
 */
export async function writeAudit(
  input: AuditInput,
  client: Pick<Prisma.TransactionClient, "auditEvent"> = db,
): Promise<void> {
  await writeAudits([input], client);
}

/** Many events at once, for changes that touch many records (imports). */
export async function writeAudits(
  inputs: AuditInput[],
  client: Pick<Prisma.TransactionClient, "auditEvent"> = db,
): Promise<void> {
  if (inputs.length === 0) return;
  await client.auditEvent.createMany({
    data: inputs.map((input) => ({
      action: input.action,
      tenantId: input.tenantId ?? null,
      actorUserId: input.actorUserId ?? null,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata,
      ipAddress: input.ipAddress ?? null,
    })),
  });
}
