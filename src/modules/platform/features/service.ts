import "server-only";
import type { Tx } from "@/server/db";
import { effectiveSwitches, type SwitchKey } from "./catalogue";

/**
 * The features and options that are on for a tenant. Services call this inside their own
 * tenant transaction, so an option is respected whichever screen or action called them.
 * Only `tenants/service.ts` changes the switches.
 */
export async function tenantSwitches(tx: Tx, tenantId: string): Promise<Set<SwitchKey>> {
  const rows = await tx.tenantFeature.findMany({ where: { tenantId }, select: { key: true } });
  return effectiveSwitches(rows.map((r) => r.key));
}
