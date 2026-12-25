import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icon";
import { getCurrentUser } from "@/modules/platform/auth/current";
import { countUnread } from "@/modules/platform/notifications/service";
import { signOutAction } from "./actions";
import { menuFor } from "./menu";
import { MobileMenu, NavLinks } from "./nav-links";

/**
 * Shell for every signed-in page (US-119, US-124): the grouped menu at the side, on small
 * screens behind a button, with the person's account at the bottom.
 */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:flex-row">
      <a
        href="#content"
        className="bg-brand text-on-brand sr-only rounded-md px-4 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10"
      >
        Skip the menu
      </a>
      <aside className="bg-menu text-menu-text sticky top-0 hidden h-dvh w-60 shrink-0 [scrollbar-width:thin] [scrollbar-color:var(--menu-selected)_transparent] flex-col overflow-y-auto lg:flex">
        <Suspense fallback={<Brand />}>
          <Menu />
        </Suspense>
      </aside>
      <header className="bg-menu text-menu-text sticky top-0 z-10 flex h-14 items-center gap-2 px-3 lg:hidden">
        <MobileMenu>
          <Suspense fallback={<Brand />}>
            <Menu />
          </Suspense>
        </MobileMenu>
        <Brand />
        <Suspense>
          <NotificationBell />
        </Suspense>
      </header>
      <div id="content" tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none">
        {children}
      </div>
    </div>
  );
}

const Brand = () => (
  <Link
    href="/app"
    className="text-menu-selected-text block px-3 py-4 text-xl font-semibold tracking-tight"
  >
    Nexora
  </Link>
);

const unreadOf = (user: { userId: string; tenant: { id: string } | null }) =>
  user.tenant ? countUnread(user.tenant.id, user.userId) : 0;

async function Menu() {
  // Pages enforce access themselves; the menu only decides what to show.
  const user = await getCurrentUser();
  if (!user) return <Brand />;
  const unread = await unreadOf(user);
  const initials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean);
  return (
    <>
      <div className="px-2">
        <Brand />
      </div>
      <div className="flex-1 px-2 pb-6">
        <NavLinks groups={menuFor(user)} unread={unread} />
      </div>
      <div className="border-menu-selected bg-menu sticky bottom-0 flex items-center gap-1 border-t p-2 text-sm">
        <Link
          href="/app/account/sessions"
          className="hover:bg-menu-selected flex min-w-0 flex-1 items-center gap-2 rounded-md p-1.5"
        >
          <span
            aria-hidden
            className="bg-menu-selected text-menu-selected-text flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
          >
            {[initials[0], initials.length > 1 ? initials.at(-1) : ""].join("").toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="text-menu-selected-text block font-semibold">My account</span>
            <span className="block truncate text-xs">{user.displayName}</span>
            <span className="block truncate text-xs">
              {user.tenant?.name ??
                (user.isPlatformAdmin ? "Platform administration" : "No organisation")}
            </span>
          </span>
        </Link>
        <form action={signOutAction}>
          <button
            type="submit"
            className="border-menu-text/40 hover:border-menu-text hover:text-menu-selected-text rounded-md border px-2 py-1.5 text-xs whitespace-nowrap"
          >
            Sign out
          </button>
        </form>
      </div>
    </>
  );
}

async function NotificationBell() {
  const user = await getCurrentUser();
  if (!user?.tenant) return null;
  const unread = await unreadOf(user);
  return (
    <Link
      href="/app/notifications"
      aria-label={unread === 0 ? "Notifications" : `Notifications, ${unread} unread`}
      className="hover:bg-menu-selected relative ml-auto rounded-md p-1.5"
    >
      <Icon name="bell" className="size-6" />
      {unread > 0 ? (
        <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-red-700 px-1 text-[10px] leading-4 font-semibold text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
