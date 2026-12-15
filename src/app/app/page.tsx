import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui";
import { requireUser } from "@/modules/platform/auth/current";
import { listAvailableTenants } from "@/modules/platform/auth/service";
import { signOutAction, switchTenantAction } from "./actions";

export const metadata: Metadata = { title: "Home" };

export default function AppHomePage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-12">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <AppHome />
      </Suspense>
    </main>
  );
}

async function AppHome() {
  const user = await requireUser();
  const tenants = await listAvailableTenants(user.userId);

  return (
    <>
      <header className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest text-blue-600 uppercase">Nexora</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Welcome, {user.displayName}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{user.email}</p>
        </div>
        <form action={signOutAction}>
          <Button className="bg-zinc-700 hover:bg-zinc-800" type="submit">
            Sign out
          </Button>
        </form>
      </header>

      {user.isPlatformAdmin ? (
        <section className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">
          <h2 className="font-semibold">Platform super administrator</h2>
          <p className="mt-1">You administer the whole Nexora platform.</p>
          <Link
            href="/app/platform/tenants"
            className="mt-3 inline-block rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
          >
            Manage tenants →
          </Link>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-zinc-500">Organisation</h2>
        {user.tenant ? (
          <div className="rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
            <p className="text-base font-medium">{user.tenant.name}</p>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">
              Roles: {user.roles.length ? user.roles.join(", ") : "none"}
            </p>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">
              Permissions: {user.permissions.length}
            </p>
          </div>
        ) : tenants.length > 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Choose an organisation to work in.
          </p>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            You are not a member of any organisation yet.
          </p>
        )}

        {tenants.length > 1 || (tenants.length === 1 && !user.tenant) ? (
          <ul className="flex flex-wrap gap-2">
            {tenants.map((t) => (
              <li key={t.id}>
                <form action={switchTenantAction}>
                  <input type="hidden" name="tenantId" value={t.id} />
                  <button
                    type="submit"
                    disabled={t.id === user.tenant?.id}
                    className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:border-blue-600 disabled:border-blue-600 disabled:text-blue-700 dark:border-zinc-700"
                  >
                    {t.name}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}
