/**
 * Development seed. Idempotent: safe to run repeatedly.
 * Run with: npm run db:seed
 *
 * Creates the permission catalogue, a demo tenant ("ABC Technologies") with
 * departments, a location, the system roles, and a demo org admin user.
 *
 * Demo login (local development only):
 *   email:    admin@abc-technologies.test
 *   password: abc-demo-local-only-2026
 */
import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  PERMISSIONS,
  SYSTEM_ROLES,
  permissionParts,
  type PermissionKey,
} from "../src/modules/platform/rbac/catalogue";

const DEMO_ADMIN_EMAIL = "admin@abc-technologies.test";
const DEMO_ADMIN_PASSWORD = "abc-demo-local-only-2026";

if (process.env.NODE_ENV === "production") {
  throw new Error("The development seed must not run in production.");
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function syncPermissions() {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    const { module, action } = permissionParts(key as PermissionKey);
    await db.permission.upsert({
      where: { key },
      update: { description, module, action },
      create: { key, description, module, action },
    });
  }
}

async function syncSystemRoles(tenantId: string) {
  const permissions = await db.permission.findMany({ select: { id: true, key: true } });
  const idByKey = new Map(permissions.map((p) => [p.key, p.id]));

  for (const def of SYSTEM_ROLES) {
    const role = await db.role.upsert({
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
    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    await db.rolePermission.createMany({
      data: def.permissions.map((key) => ({ roleId: role.id, permissionId: idByKey.get(key)! })),
    });
  }
}

async function main() {
  await syncPermissions();

  const tenant = await db.tenant.upsert({
    where: { slug: "abc-technologies" },
    update: {},
    create: { slug: "abc-technologies", name: "ABC Technologies", status: "ACTIVE" },
  });

  const org = await db.organisation.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: "ABC Technologies" } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: "ABC Technologies",
      legalName: "ABC Technologies Pvt Ltd",
      country: "IN",
    },
  });

  for (const name of ["IT", "HR", "Finance", "Operations", "Security"]) {
    await db.department.upsert({
      where: { organisationId_name: { organisationId: org.id, name } },
      update: {},
      create: {
        tenantId: tenant.id,
        organisationId: org.id,
        name,
        code: name.slice(0, 3).toUpperCase(),
      },
    });
  }

  await db.location.upsert({
    where: { organisationId_name: { organisationId: org.id, name: "Head Office" } },
    update: {},
    create: { tenantId: tenant.id, organisationId: org.id, name: "Head Office" },
  });

  await syncSystemRoles(tenant.id);

  // Local-only demo login so developers can sign in straight after seeding.
  // Never used outside development: the seed refuses to run in production.
  const admin = await db.user.upsert({
    where: { email: DEMO_ADMIN_EMAIL },
    update: {},
    create: {
      email: DEMO_ADMIN_EMAIL,
      displayName: "ABC Admin",
      status: "ACTIVE",
      passwordHash: await hash(DEMO_ADMIN_PASSWORD, {
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
      }),
    },
  });

  const membership = await db.membership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: admin.id } },
    update: {},
    create: { tenantId: tenant.id, userId: admin.id, status: "ACTIVE" },
  });

  const orgAdminRole = await db.role.findUniqueOrThrow({
    where: { tenantId_key: { tenantId: tenant.id, key: "org_admin" } },
  });
  await db.membershipRole.upsert({
    where: { membershipId_roleId: { membershipId: membership.id, roleId: orgAdminRole.id } },
    update: {},
    create: { membershipId: membership.id, roleId: orgAdminRole.id },
  });

  console.log(`Seeded tenant "${tenant.name}" with ${SYSTEM_ROLES.length} system roles.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
