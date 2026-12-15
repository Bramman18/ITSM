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
 */
export async function writeAudit(
  input: AuditInput,
  client: Pick<Prisma.TransactionClient, "auditEvent"> = db,
): Promise<void> {
  await client.auditEvent.create({
    data: {
      action: input.action,
      tenantId: input.tenantId ?? null,
      actorUserId: input.actorUserId ?? null,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata,
      ipAddress: input.ipAddress ?? null,
    },
  });
}
