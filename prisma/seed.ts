/**
 * Development seed. Idempotent: safe to run repeatedly.
 * Run with: npm run db:seed
 *
 * Creates the permission catalogue, a demo tenant ("ABC Technologies") with
 * departments, a location, six demo employees, five demo applications, the system roles, and a demo org admin user.
 *
 * Demo login (local development only):
 *   email:    admin@abc-technologies.test
 *   password: abc-demo-local-only-2026
 * The same password works for three demo employees who request and approve access:
 *   meera.iyer@ (Employee), daniel.okoro@ (Manager), lucas.ferreira@ (Manager)
 */
import "dotenv/config";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { SYSTEM_ROLES } from "../src/modules/platform/rbac/catalogue";
import { ALL_SWITCHES } from "../src/modules/platform/features/catalogue";
import {
  provisionSystemRoles,
  syncPermissionCatalogue,
} from "../src/modules/platform/rbac/provision";

const DEMO_ADMIN_EMAIL = "admin@abc-technologies.test";
const DEMO_ADMIN_PASSWORD = "abc-demo-local-only-2026";

if (process.env.NODE_ENV === "production") {
  throw new Error("The development seed must not run in production.");
}

// The seed sets up several tenants at once, so it uses the system view (bypass).
const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL!,
    options: "-c app.bypass_rls=on",
  }),
});

async function main() {
  await syncPermissionCatalogue(db);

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

  const headOffice = await db.location.upsert({
    where: { organisationId_name: { organisationId: org.id, name: "Head Office" } },
    update: {},
    create: { tenantId: tenant.id, organisationId: org.id, name: "Head Office" },
  });

  // A small demo staff list with reporting lines (fictional people, .test addresses).
  const departmentId = async (name: string) =>
    (
      await db.department.findUniqueOrThrow({
        where: { organisationId_name: { organisationId: org.id, name } },
      })
    ).id;
  const staff = [
    ["ABC-001", "Asha", "Raman", "Chief Information Officer", "IT", null],
    ["ABC-002", "Daniel", "Okoro", "IT Operations Manager", "IT", "ABC-001"],
    ["ABC-003", "Meera", "Iyer", "Service Desk Analyst", "IT", "ABC-002"],
    ["ABC-004", "Lucas", "Ferreira", "Security Analyst", "Security", "ABC-001"],
    ["ABC-005", "Priya", "Nair", "HR Business Partner", "HR", null],
    ["ABC-006", "Tom", "Becker", "Financial Controller", "Finance", null],
  ] as const;
  const employeeIds = new Map<string, string>();
  for (const [employeeNumber, firstName, lastName, jobTitle, dept, manager] of staff) {
    const e = await db.employee.upsert({
      where: { tenantId_employeeNumber: { tenantId: tenant.id, employeeNumber } },
      update: {},
      create: {
        tenantId: tenant.id,
        organisationId: org.id,
        employeeNumber,
        firstName,
        lastName,
        jobTitle,
        workEmail: `${firstName}.${lastName}@abc-technologies.test`.toLowerCase(),
        startDate: new Date("2023-04-01T00:00:00Z"),
        departmentId: await departmentId(dept),
        locationId: headOffice.id,
        managerId: manager ? employeeIds.get(manager) : null,
      },
    });
    employeeIds.set(employeeNumber, e.id);
  }

  // A small demo application catalogue; one entry has no owner on purpose.
  const applications = [
    ["Microsoft 365", "Microsoft", "PRODUCTIVITY", "HIGH", "ABC-002", "ABC-003"],
    ["Qualys VMDR", "Qualys", "SECURITY", "HIGH", "ABC-004", "ABC-002"],
    ["GitHub", "GitHub", "DEVELOPMENT", "HIGH", "ABC-002", null],
    ["Payroll", null, "FINANCE_HR", "CRITICAL", "ABC-006", "ABC-005"],
    ["Meeting room booking", null, "OTHER", "LOW", null, null],
  ] as const;
  for (const [name, vendor, category, criticality, owner, backup] of applications) {
    await db.application.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name } },
      update: {},
      create: {
        tenantId: tenant.id,
        organisationId: org.id,
        name,
        vendor,
        category,
        criticality,
        ownerId: owner ? employeeIds.get(owner) : null,
        backupOwnerId: backup ? employeeIds.get(backup) : null,
      },
    });
  }

  await provisionSystemRoles(db, tenant.id);

  // A new demo tenant starts with every feature; later choices are left alone.
  if ((await db.tenantFeature.count({ where: { tenantId: tenant.id } })) === 0) {
    await db.tenantFeature.createMany({
      data: ALL_SWITCHES.map((key) => ({ tenantId: tenant.id, key })),
    });
  }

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

  // Demo employees who can sign in, to try access requests: Meera reports to Daniel, who
  // owns GitHub; Lucas owns Qualys VMDR. Accounts changed or removed later are left alone.
  for (const [employeeNumber, roleKey] of [
    ["ABC-003", "employee"],
    ["ABC-002", "manager"],
    ["ABC-004", "manager"],
  ] as const) {
    const employee = await db.employee.findUniqueOrThrow({
      where: { tenantId_employeeNumber: { tenantId: tenant.id, employeeNumber } },
    });
    if (!employee.workEmail) continue;
    if (await db.user.findUnique({ where: { email: employee.workEmail } })) continue;
    const role = await db.role.findUniqueOrThrow({
      where: { tenantId_key: { tenantId: tenant.id, key: roleKey } },
    });
    const { id } = await db.membership.create({
      data: {
        tenant: { connect: { id: tenant.id } },
        status: "ACTIVE",
        user: {
          create: {
            email: employee.workEmail,
            displayName: `${employee.firstName} ${employee.lastName}`,
            status: "ACTIVE",
            passwordHash: admin.passwordHash,
          },
        },
        roles: { create: { roleId: role.id } },
      },
    });
    await db.employee.update({ where: { id: employee.id }, data: { membershipId: id } });
  }

  console.log(`Seeded tenant "${tenant.name}" with ${SYSTEM_ROLES.length} system roles.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
