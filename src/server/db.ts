import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@/generated/prisma/client";
import { env } from "@/server/env";

/**
 * Database clients. Tenant-owned tables are protected by PostgreSQL Row-Level
 * Security (CR-0010): their rows are visible only inside `withTenant(tenantId, …)`.
 *
 * - `db`: the normal client. Use it directly only for tables that belong to no
 *   tenant (users, sessions, sign-in links, tenants, permissions) and wrap every
 *   tenant query in `withTenant`. Outside it, tenant-owned tables look empty.
 * - `systemDb`: sees every tenant. Only for work that must cross tenants by design:
 *   sign-in (which organisations does this person belong to?), platform
 *   administration, and audit look-ups of platform events. Every use is deliberate
 *   and listed in docs/07-security/tenant-isolation.md.
 *
 * Both use the application's database login, which is not a superuser, so the
 * policies apply. One client per process: Next.js hot reload would otherwise open
 * new connection pools on every change.
 */

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  systemPrisma?: PrismaClient;
};

function createClient(options?: string) {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL, options });
  return new PrismaClient({
    adapter,
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createClient();
// Every connection of this pool starts with the bypass setting on.
export const systemDb = globalForPrisma.systemPrisma ?? createClient("-c app.bypass_rls=on");

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
  globalForPrisma.systemPrisma = systemDb;
}

export type Tx = Prisma.TransactionClient;

/**
 * Run `work` in a transaction that can see exactly one tenant's rows. The setting
 * is local to the transaction, so it can never leak to another request through the
 * connection pool.
 */
export async function withTenant<T>(
  tenantId: string,
  work: (tx: Tx) => Promise<T>,
  options?: { timeout?: number },
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
    return work(tx);
  }, options);
}
