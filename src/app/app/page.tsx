import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { formatDay } from "@/components/page-shell";
import { myEquipment } from "@/modules/assets/queries";
import { myTasks } from "@/modules/checklists/queries";
import { isOverdue } from "@/modules/checklists/rules";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { listAvailableTenants } from "@/modules/platform/auth/service";
import { switchTenantAction } from "./actions";

export const metadata: Metadata = { title: "Home" };

export default function AppHomePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-10">
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <AppHome />
      </Suspense>
    </main>
  );
}

async function AppHome() {
  const user = await requirePageAccess("/app");
  const tenants = await listAvailableTenants(user.userId);
  const tasks =
    user.tenant && hasPermissions(user, "employee:read") && hasFeature(user, "employees.checklists")
      ? await myTasks(user.tenant.id, user.userId)
      : [];
  const equipment =
    user.tenant && hasFeature(user, "assets.own_equipment")
      ? await myEquipment(user.tenant.id, user.userId)
      : [];
  const now = new Date();
  const overdue = tasks.filter((t) => isOverdue(t, now)).length;

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome, {user.displayName}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {user.email} ·{" "}
          <Link href="/app/account/sessions" className="text-blue-600 hover:underline">
            My sessions
          </Link>
        </p>
      </div>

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

      {tasks.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-zinc-500">For you to do</h2>
          <Link
            href="/app/employees/checklists"
            className="rounded-lg border border-zinc-200 p-4 text-sm hover:border-blue-600 dark:border-zinc-800"
          >
            <span className="font-medium">
              {tasks.length === 1 ? "1 task" : `${tasks.length} tasks`}
            </span>{" "}
            for people who join, change job or leave
            {overdue > 0 ? (
              <span className="text-red-700 dark:text-red-300">, {overdue} overdue</span>
            ) : null}{" "}
            →
          </Link>
        </section>
      ) : null}

      {equipment.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-zinc-500">Your equipment</h2>
          <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
            {equipment.map((a) => (
              <li key={a.id} className="flex flex-col gap-1 p-4">
                <span className="font-medium">{a.name}</span>
                <span className="text-xs text-zinc-500">
                  Tag {a.tag}
                  {a.serialNumber ? ` · serial number ${a.serialNumber}` : ""} · since{" "}
                  {formatDay(a.since)}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-zinc-500">Is something wrong? Tell your IT team.</p>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-zinc-500">Organisation</h2>
        {user.tenant ? (
          <div className="rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
            <p className="text-base font-medium">{user.tenant.name}</p>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">
              Your roles: {user.roles.length ? user.roles.join(", ") : "none"}
            </p>
            {hasPermissions(user, "user:read") ? (
              <Link href="/app/people" className="mt-3 inline-block text-blue-600 hover:underline">
                People in {user.tenant.name} →
              </Link>
            ) : null}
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
