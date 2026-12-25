import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { withTenant } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { entityHistory as history } from "@/modules/platform/audit/query";
import { isCountryCode, isTimeZone } from "./reference";

/**
 * Organisation profile (US-103), departments and locations (US-104).
 *
 * Each tenant currently has one organisation, created with the tenant (CR-0004);
 * every function works on that organisation. Callers must have checked the actor's
 * permissions in the tenant. Structure changes run in a transaction that locks the
 * tenant row, so two administrators cannot create a department loop at the same time.
 */

type Tx = Prisma.TransactionClient;
type Fields = Record<string, string | null>;

// ─────────────────────────────────────────────────────────────
// Shared helpers
// ─────────────────────────────────────────────────────────────

async function primaryOrganisation(client: Pick<Tx, "organisation">, tenantId: string) {
  return client.organisation.findFirst({ where: { tenantId }, orderBy: { createdAt: "asc" } });
}

async function lockTenant(tx: Tx, tenantId: string) {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
}

/** Only the fields that differ, as {before, after}; null when nothing changed. */
function diff(before: Fields, after: Fields) {
  const keys = Object.keys(after).filter((k) => before[k] !== after[k]);
  if (keys.length === 0) return null;
  return {
    before: Object.fromEntries(keys.map((k) => [k, before[k]])),
    after: Object.fromEntries(keys.map((k) => [k, after[k]])),
  };
}

function pick<T extends Fields>(row: Record<string, unknown>, keys: readonly (keyof T)[]): T {
  return Object.fromEntries(keys.map((k) => [k, (row[k as string] as string | null) ?? null])) as T;
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Thrown inside a transaction to roll it back and return a typed error. */
class Refused<E extends string> extends Error {
  constructor(readonly code: E) {
    super(code);
  }
}

export type { HistoryEntry } from "@/modules/platform/audit/query";

// ─────────────────────────────────────────────────────────────
// Organisation profile (US-103)
// ─────────────────────────────────────────────────────────────

const PROFILE_FIELDS = ["name", "legalName", "industry", "country", "timezone"] as const;

export interface ProfileInput extends Fields {
  name: string;
  legalName: string | null;
  industry: string | null;
  country: string | null;
  timezone: string;
}

export async function getOrganisationProfile(tenantId: string) {
  const org = await withTenant(tenantId, (tx) => primaryOrganisation(tx, tenantId));
  if (!org) return null;
  return {
    id: org.id,
    ...pick<ProfileInput>(org, PROFILE_FIELDS),
    updatedAt: org.updatedAt,
    history: await history(tenantId, "Organisation", org.id),
  };
}

export type ProfileError = "not_found" | "name_taken" | "invalid_country" | "invalid_timezone";

export async function updateOrganisationProfile(
  tenantId: string,
  input: ProfileInput,
  actor: Actor,
): Promise<{ ok: true; changed: boolean } | { ok: false; error: ProfileError }> {
  // Only the known fields are written and audited, whatever else the caller passed.
  input = pick<ProfileInput>(input, PROFILE_FIELDS);
  if (input.country && !isCountryCode(input.country))
    return { ok: false, error: "invalid_country" };
  if (!isTimeZone(input.timezone)) return { ok: false, error: "invalid_timezone" };

  try {
    return await withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const org = await primaryOrganisation(tx, tenantId);
      if (!org) throw new Refused("not_found");

      const changes = diff(pick<ProfileInput>(org, PROFILE_FIELDS), input);
      if (!changes) return { ok: true, changed: false } as const;

      await tx.organisation.update({ where: { id: org.id }, data: input });
      await writeAudit(
        {
          action: "organisation.updated",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Organisation",
          entityId: org.id,
          metadata: changes,
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true, changed: true } as const;
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code as ProfileError };
    if (isUniqueViolation(err)) return { ok: false, error: "name_taken" };
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// Departments (US-104)
// ─────────────────────────────────────────────────────────────

const DEPARTMENT_FIELDS = ["name", "code", "costCentre", "parentId"] as const;

export interface DepartmentInput extends Fields {
  name: string;
  code: string | null;
  costCentre: string | null;
  parentId: string | null;
}

export interface DepartmentRow {
  id: string;
  name: string;
  code: string | null;
  costCentre: string | null;
  parentId: string | null;
  depth: number;
  childCount: number;
}

/** All departments in tree order (each parent followed by its children, A–Z). */
export async function listDepartments(tenantId: string): Promise<DepartmentRow[]> {
  const all = await withTenant(tenantId, (tx) =>
    tx.department.findMany({
      where: { tenantId },
      select: { id: true, name: true, code: true, costCentre: true, parentId: true },
      orderBy: { name: "asc" },
    }),
  );
  const ids = new Set(all.map((d) => d.id));
  const children = new Map<string | null, typeof all>();
  for (const d of all) {
    const key = d.parentId && ids.has(d.parentId) ? d.parentId : null;
    children.set(key, [...(children.get(key) ?? []), d]);
  }
  const out: DepartmentRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const d of children.get(parent) ?? []) {
      out.push({ ...d, depth, childCount: children.get(d.id)?.length ?? 0 });
      walk(d.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export async function getDepartment(tenantId: string, id: string) {
  const d = await withTenant(tenantId, (tx) =>
    tx.department.findFirst({
      where: { tenantId, id },
      include: {
        parent: { select: { id: true, name: true } },
        children: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      },
    }),
  );
  if (!d) return null;
  return {
    id: d.id,
    ...pick<DepartmentInput>(d, DEPARTMENT_FIELDS),
    parent: d.parent,
    children: d.children,
    history: await history(tenantId, "Department", d.id),
  };
}

export type DepartmentError =
  | "not_found"
  | "no_organisation"
  | "name_taken"
  | "parent_not_found"
  | "cycle"
  | "has_children"
  | "has_employees"
  | "has_assets";

type DeptResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: DepartmentError; /** employees still assigned */ count?: number };

async function departmentGuard<T>(work: () => Promise<DeptResult<T>>): Promise<DeptResult<T>> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code as DepartmentError };
    if (isUniqueViolation(err)) return { ok: false, error: "name_taken" };
    throw err;
  }
}

/** Names are unique per organisation, ignoring case ("Finance" and "finance" clash). */
async function assertDepartmentNameFree(
  tx: Tx,
  organisationId: string,
  name: string,
  exceptId?: string,
) {
  const clash = await tx.department.findFirst({
    where: {
      organisationId,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new Refused("name_taken");
}

/**
 * The new parent must be in the same organisation, and (when moving an existing
 * department) must not be the department itself or one of its descendants.
 */
async function assertParentAllowed(
  tx: Tx,
  organisationId: string,
  parentId: string | null,
  movingId?: string,
) {
  if (!parentId) return;
  const all = await tx.department.findMany({
    where: { organisationId },
    select: { id: true, parentId: true },
  });
  const parentOf = new Map(all.map((d) => [d.id, d.parentId]));
  if (!parentOf.has(parentId)) throw new Refused("parent_not_found");
  if (!movingId) return;
  // Walk up from the proposed parent; reaching the moving department would make a loop.
  const seen = new Set<string>();
  for (let at: string | null | undefined = parentId; at; at = parentOf.get(at)) {
    if (at === movingId) throw new Refused("cycle");
    if (seen.has(at)) break; // defensive: existing data already loops
    seen.add(at);
  }
}

export async function createDepartment(
  tenantId: string,
  input: DepartmentInput,
  actor: Actor,
): Promise<DeptResult<{ id: string }>> {
  // Only the known fields are written and audited, whatever else the caller passed.
  input = pick<DepartmentInput>(input, DEPARTMENT_FIELDS);
  return departmentGuard(() =>
    withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const org = await primaryOrganisation(tx, tenantId);
      if (!org) throw new Refused("no_organisation");
      await assertDepartmentNameFree(tx, org.id, input.name);
      await assertParentAllowed(tx, org.id, input.parentId);

      const d = await tx.department.create({
        data: { ...input, tenantId, organisationId: org.id },
      });
      await writeAudit(
        {
          action: "department.created",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Department",
          entityId: d.id,
          metadata: { after: input },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true, id: d.id } as const;
    }),
  );
}

export async function updateDepartment(
  tenantId: string,
  id: string,
  input: DepartmentInput,
  actor: Actor,
): Promise<DeptResult<{ changed: boolean }>> {
  // Only the known fields are written and audited, whatever else the caller passed.
  input = pick<DepartmentInput>(input, DEPARTMENT_FIELDS);
  return departmentGuard<{ changed: boolean }>(() =>
    withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const d = await tx.department.findFirst({ where: { tenantId, id } });
      if (!d) throw new Refused("not_found");
      await assertDepartmentNameFree(tx, d.organisationId, input.name, id);
      await assertParentAllowed(tx, d.organisationId, input.parentId, id);

      const changes = diff(pick<DepartmentInput>(d, DEPARTMENT_FIELDS), input);
      if (!changes) return { ok: true, changed: false } as const;

      await tx.department.update({ where: { id }, data: input });
      await writeAudit(
        {
          action: "department.updated",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Department",
          entityId: id,
          metadata: changes,
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true, changed: true } as const;
    }),
  );
}

/**
 * Removal is blocked while the department has sub-departments or employees, exited ones
 * included, because their history refers to it (US-104 criterion 3, US-205), and
 * while equipment is recorded there (US-301).
 */
export async function deleteDepartment(
  tenantId: string,
  id: string,
  actor: Actor,
): Promise<DeptResult<object>> {
  return departmentGuard(() =>
    withTenant(tenantId, async (tx): Promise<DeptResult<object>> => {
      await lockTenant(tx, tenantId);
      const d = await tx.department.findFirst({ where: { tenantId, id } });
      if (!d) throw new Refused("not_found");
      if ((await tx.department.count({ where: { parentId: id } })) > 0) {
        throw new Refused("has_children");
      }
      const employees = await tx.employee.count({ where: { tenantId, departmentId: id } });
      if (employees > 0) return { ok: false, error: "has_employees", count: employees } as const;
      const assets = await tx.asset.count({ where: { tenantId, departmentId: id } });
      if (assets > 0) return { ok: false, error: "has_assets", count: assets } as const;
      await tx.department.delete({ where: { id } });
      await writeAudit(
        {
          action: "department.deleted",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Department",
          entityId: id,
          metadata: { before: pick<DepartmentInput>(d, DEPARTMENT_FIELDS) },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true } as const;
    }),
  );
}

// ─────────────────────────────────────────────────────────────
// Locations (US-104)
// ─────────────────────────────────────────────────────────────

const LOCATION_FIELDS = [
  "name",
  "addressLine1",
  "addressLine2",
  "city",
  "region",
  "postalCode",
  "country",
] as const;

export interface LocationInput extends Fields {
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
}

export async function listLocations(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx.location.findMany({
      where: { tenantId },
      select: { id: true, name: true, city: true, region: true, country: true },
      orderBy: { name: "asc" },
    }),
  );
}

export async function getLocation(tenantId: string, id: string) {
  const l = await withTenant(tenantId, (tx) => tx.location.findFirst({ where: { tenantId, id } }));
  if (!l) return null;
  return {
    id: l.id,
    ...pick<LocationInput>(l, LOCATION_FIELDS),
    history: await history(tenantId, "Location", l.id),
  };
}

export type LocationError =
  | "not_found"
  | "no_organisation"
  | "name_taken"
  | "invalid_country"
  | "has_employees"
  | "has_assets";

type LocResult<T> =
  | ({ ok: true } & T)
  | { ok: false; error: LocationError; /** employees still assigned */ count?: number };

async function locationGuard<T>(work: () => Promise<LocResult<T>>): Promise<LocResult<T>> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code as LocationError };
    if (isUniqueViolation(err)) return { ok: false, error: "name_taken" };
    throw err;
  }
}

async function assertLocationNameFree(
  tx: Tx,
  organisationId: string,
  name: string,
  exceptId?: string,
) {
  const clash = await tx.location.findFirst({
    where: {
      organisationId,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new Refused("name_taken");
}

export async function createLocation(
  tenantId: string,
  input: LocationInput,
  actor: Actor,
): Promise<LocResult<{ id: string }>> {
  // Only the known fields are written and audited, whatever else the caller passed.
  input = pick<LocationInput>(input, LOCATION_FIELDS);
  if (input.country && !isCountryCode(input.country))
    return { ok: false, error: "invalid_country" };
  return locationGuard(() =>
    withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const org = await primaryOrganisation(tx, tenantId);
      if (!org) throw new Refused("no_organisation");
      await assertLocationNameFree(tx, org.id, input.name);

      const l = await tx.location.create({ data: { ...input, tenantId, organisationId: org.id } });
      await writeAudit(
        {
          action: "location.created",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Location",
          entityId: l.id,
          metadata: { after: input },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true, id: l.id } as const;
    }),
  );
}

export async function updateLocation(
  tenantId: string,
  id: string,
  input: LocationInput,
  actor: Actor,
): Promise<LocResult<{ changed: boolean }>> {
  // Only the known fields are written and audited, whatever else the caller passed.
  input = pick<LocationInput>(input, LOCATION_FIELDS);
  if (input.country && !isCountryCode(input.country))
    return { ok: false, error: "invalid_country" };
  return locationGuard<{ changed: boolean }>(() =>
    withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const l = await tx.location.findFirst({ where: { tenantId, id } });
      if (!l) throw new Refused("not_found");
      await assertLocationNameFree(tx, l.organisationId, input.name, id);

      const changes = diff(pick<LocationInput>(l, LOCATION_FIELDS), input);
      if (!changes) return { ok: true, changed: false } as const;

      await tx.location.update({ where: { id }, data: input });
      await writeAudit(
        {
          action: "location.updated",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Location",
          entityId: id,
          metadata: changes,
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true, changed: true } as const;
    }),
  );
}

/** Blocked while employees (exited ones included) are assigned (US-205) or equipment is there. */
export async function deleteLocation(
  tenantId: string,
  id: string,
  actor: Actor,
): Promise<LocResult<object>> {
  return locationGuard(() =>
    withTenant(tenantId, async (tx): Promise<LocResult<object>> => {
      await lockTenant(tx, tenantId);
      const l = await tx.location.findFirst({ where: { tenantId, id } });
      if (!l) throw new Refused("not_found");
      const employees = await tx.employee.count({ where: { tenantId, locationId: id } });
      if (employees > 0) return { ok: false, error: "has_employees", count: employees } as const;
      const assets = await tx.asset.count({ where: { tenantId, locationId: id } });
      if (assets > 0) return { ok: false, error: "has_assets", count: assets } as const;
      await tx.location.delete({ where: { id } });
      await writeAudit(
        {
          action: "location.deleted",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Location",
          entityId: id,
          metadata: { before: pick<LocationInput>(l, LOCATION_FIELDS) },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true } as const;
    }),
  );
}
