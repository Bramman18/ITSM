import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icon";
import { formatDay } from "@/components/page-shell";
import { myEquipment } from "@/modules/assets/queries";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { listAvailableTenants } from "@/modules/platform/auth/service";
import { switchTenantAction } from "./actions";
import { attentionFor } from "./attention";
import { menuFor } from "./menu";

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
  const [tenants, attention, equipment] = await Promise.all([
    listAvailableTenants(user.userId),
    attentionFor(user),
    user.tenant && hasFeature(user, "assets.own_equipment")
      ? myEquipment(user.tenant.id, user.userId)
      : [],
  ]);
  const canSwitch = tenants.length > 1 || (tenants.length === 1 && !user.tenant);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Welcome, {user.displayName}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          {user.tenant
            ? user.tenant.name
            : tenants.length > 0
              ? "Choose an organisation to work in."
              : user.isPlatformAdmin
                ? "Platform administration"
                : "You are not a member of any organisation yet."}
        </p>
      </div>

      {canSwitch ? (
        <section aria-label="Choose an organisation">
          <ul className="flex flex-wrap gap-2">
            {tenants.map((t) => (
              <li key={t.id}>
                <form action={switchTenantAction}>
                  <input type="hidden" name="tenantId" value={t.id} />
                  <button
                    type="submit"
                    disabled={t.id === user.tenant?.id}
                    className="bg-surface hover:border-brand disabled:border-brand disabled:text-brand-ink rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700"
                  >
                    {t.name}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {attention.length > 0 ? (
        <section className="bg-surface rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
          <h2 className="mb-2 text-lg font-semibold">Needs your attention</h2>
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {attention.map((a) => (
              <li key={a.href}>
                <Link
                  href={a.href}
                  className="hover:text-link flex items-center gap-3 py-2.5 hover:underline"
                >
                  <span
                    aria-hidden
                    className={`size-2 shrink-0 rounded-full ${a.urgent ? "bg-red-600" : "bg-brand"}`}
                  />
                  <span className="flex-1">
                    {a.urgent ? <span className="sr-only">Urgent: </span> : null}
                    {a.text}
                  </span>
                  <span aria-hidden className="text-link font-semibold">
                    Open
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Where do you want to go?</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {menuFor(user).map((g) => (
            <li
              key={g.label}
              className="bg-surface flex gap-4 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800"
            >
              <span className="bg-menu text-menu-text flex size-11 shrink-0 items-center justify-center rounded-lg">
                <Icon name={g.icon} className="size-6" />
              </span>
              <div className="min-w-0">
                <h3 className="font-semibold">{g.label}</h3>
                <ul className="mt-1 flex flex-col text-sm">
                  {g.items.map((i) => (
                    <li key={i.href}>
                      <Link href={i.href} className="text-link block py-1 hover:underline">
                        {i.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {equipment.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-zinc-500">Your equipment</h2>
          <ul className="bg-surface divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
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
    </>
  );
}
