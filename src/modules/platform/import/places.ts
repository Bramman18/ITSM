import "server-only";
import { randomUUID } from "node:crypto";
import type { Actor, AuditInput } from "@/modules/platform/audit/audit";
import type { Tx } from "@/server/db";

/**
 * Finds the departments and locations an import names, and can add missing ones
 * (US-217 criterion 7, US-306). Callers hold the tenant lock and must have checked
 * `organisation:manage` before allowing new ones.
 */

type Kind = "Department" | "Location";
const NAME_MAX = 120;
const lower = (s: string) => s.trim().toLowerCase();

export async function importPlaces(
  tx: Tx,
  base: { tenantId: string; organisationId: string },
  createMissing: boolean,
) {
  const query = { where: { tenantId: base.tenantId }, select: { id: true, name: true } } as const;
  const index = (rows: { id: string; name: string }[]) =>
    new Map(rows.map((r) => [lower(r.name), r.id]));
  const known = {
    Department: index(await tx.department.findMany(query)),
    Location: index(await tx.location.findMany(query)),
  };
  const added: Record<Kind, { id: string; name: string }[]> = { Department: [], Location: [] };

  return {
    /** The id for a name, null for none; `bad` is told when the name cannot be used. */
    find(kind: Kind, name: string, bad: (message: string) => void): string | null {
      if (!name) return null;
      const id = known[kind].get(lower(name));
      if (id) return id;
      if (!createMissing) {
        bad(`“${name}” does not exist in Nexora. Add it, or correct the name.`);
        return null;
      }
      if (name.length > NAME_MAX) {
        bad("This name is too long.");
        return null;
      }
      const created = { id: randomUUID(), name };
      known[kind].set(lower(name), created.id);
      added[kind].push(created);
      return created.id;
    },

    notes: () =>
      (["Department", "Location"] as const)
        .filter((kind) => added[kind].length > 0)
        .map((kind) => `New ${kind.toLowerCase()}s: ${added[kind].map((p) => p.name).join(", ")}.`),

    /** Saves the new ones and returns their audit events. */
    async save(actor: Actor): Promise<AuditInput[]> {
      const data = (kind: Kind) => added[kind].map((p) => ({ ...base, ...p }));
      await tx.department.createMany({ data: data("Department") });
      await tx.location.createMany({ data: data("Location") });
      return (["Department", "Location"] as const).flatMap((kind) =>
        added[kind].map((p) => createdByImport(base.tenantId, actor, kind, p.id, { name: p.name })),
      );
    },
  };
}

/** The audit event of a record an import added. */
export const createdByImport = (
  tenantId: string,
  actor: Actor,
  entityType: string,
  entityId: string,
  after: object,
): AuditInput => ({
  action: `${entityType.toLowerCase()}.created`,
  tenantId,
  actorUserId: actor.actorUserId,
  entityType,
  entityId,
  metadata: { after: { ...after }, import: true },
  ipAddress: actor.ipAddress,
});
