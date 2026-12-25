import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser, hasPermissions } from "@/modules/platform/auth/current";
import { countUnread } from "@/modules/platform/notifications/service";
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
  if (hasPermissions(user, "employee:read"))
    items.push({ href: "/app/employees", label: "Employees" });
  if (hasPermissions(user, "application:read"))
    items.push({ href: "/app/applications", label: "Applications" });
  if (hasPermissions(user, "access_request:create"))
    items.push({ href: "/app/requests", label: "Requests" });
  if (hasPermissions(user, "asset:read")) items.push({ href: "/app/assets", label: "Assets" });
  if (hasPermissions(user, "user:read")) items.push({ href: "/app/people", label: "People" });
  if (hasPermissions(user, "organisation:read"))
    items.push({ href: "/app/organisation", label: "Organisation" });
  if (hasPermissions(user, "audit:read")) items.push({ href: "/app/audit", label: "Audit log" });
  if (user.isPlatformAdmin) items.push({ href: "/app/platform/tenants", label: "Tenants" });
  const unread = user.tenant ? await countUnread(user.tenant.id, user.userId) : null;

  return (
    <>
      <div className="min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto">
        <NavLinks items={items} />
      </div>
      <div className="flex items-center gap-4 text-sm">
        {unread !== null ? <NotificationBell unread={unread} /> : null}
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

function NotificationBell({ unread }: { unread: number }) {
  const label = unread === 0 ? "Notifications" : `Notifications, ${unread} unread`;
  return (
    <Link
      href="/app/notifications"
      aria-label={label}
      title={label}
      className="relative rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        className="size-5"
        aria-hidden
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
        />
      </svg>
      {unread > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] leading-4 font-semibold text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
