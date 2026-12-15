import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser, hasPermissions } from "@/modules/platform/auth/current";
import { signOutAction } from "./actions";
import { NavLinks, type NavItem } from "./nav-links";

/** Shell for every signed-in page (US-119): header, navigation, organisation and sign-out. */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <>
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-6 px-6">
          <Link
            href="/app"
            className="text-sm font-semibold tracking-widest text-blue-600 uppercase"
          >
            Nexora
          </Link>
          <Suspense fallback={<div className="flex-1" />}>
            <HeaderContent />
          </Suspense>
        </div>
      </header>
      {children}
    </>
  );
}

async function HeaderContent() {
  // Pages enforce access themselves; the header only decides what to show.
  const user = await getCurrentUser();
  if (!user) return <div className="flex-1" />;

  const items: NavItem[] = [{ href: "/app", label: "Home" }];
  if (hasPermissions(user, "user:read")) items.push({ href: "/app/people", label: "People" });
  if (hasPermissions(user, "organisation:read"))
    items.push({ href: "/app/organisation", label: "Organisation" });
  if (hasPermissions(user, "audit:read")) items.push({ href: "/app/audit", label: "Audit log" });
  if (user.isPlatformAdmin) items.push({ href: "/app/platform/tenants", label: "Tenants" });

  return (
    <>
      <div className="min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto">
        <NavLinks items={items} />
      </div>
      <div className="flex items-center gap-4 text-sm">
        <Link
          href="/app/account/sessions"
          title="My sessions"
          className="hidden rounded-md px-1 text-right hover:bg-zinc-100 sm:block dark:hover:bg-zinc-900"
        >
          <p className="leading-tight font-medium">{user.displayName}</p>
          <p className="text-xs leading-tight text-zinc-500">
            {user.tenant?.name ??
              (user.isPlatformAdmin ? "Platform administration" : "No organisation")}
          </p>
        </Link>
        <form action={signOutAction}>
          <button
            type="submit"
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm whitespace-nowrap hover:border-zinc-500 dark:border-zinc-700"
          >
            Sign out
          </button>
        </form>
      </div>
    </>
  );
}
