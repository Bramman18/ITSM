/**
 * Creates or refreshes a tenant's system roles from the catalogue.
 * Used by tenant creation and by the development seed, so it takes the
 * database client as a parameter and uses only relative imports.
 */
import type { Prisma } from "../../../generated/prisma/client";
import { PERMISSIONS, SYSTEM_ROLES, permissionParts, type PermissionKey } from "./catalogue";

type Client = Pick<Prisma.TransactionClient, "permission" | "role" | "rolePermission">;

/** Make sure every catalogued permission exists in the database. */
export async function syncPermissionCatalogue(client: Client): Promise<void> {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    const { module, action } = permissionParts(key as PermissionKey);
    await client.permission.upsert({
      where: { key },
      update: { description, module, action },
      create: { key, description, module, action },
    });
  }
}

/** Create or update the tenant's system roles and their permissions. */
export async function provisionSystemRoles(client: Client, tenantId: string): Promise<void> {
  const permissions = await client.permission.findMany({ select: { id: true, key: true } });
  const idByKey = new Map(permissions.map((p) => [p.key, p.id]));

  for (const def of SYSTEM_ROLES) {
    const role = await client.role.upsert({
      where: { tenantId_key: { tenantId, key: def.key } },
      update: { name: def.name, description: def.description, isSystem: true },
      create: {
        tenantId,
        key: def.key,
        name: def.name,
        description: def.description,
        isSystem: true,
      },
    });
    await client.rolePermission.deleteMany({ where: { roleId: role.id } });
    await client.rolePermission.createMany({
      data: def.permissions.map((key) => {
        const permissionId = idByKey.get(key);
        if (!permissionId)
          throw new Error(`Permission ${key} missing: run syncPermissionCatalogue`);
        return { roleId: role.id, permissionId };
      }),
    });
  }
}
