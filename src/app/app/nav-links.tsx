"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { activeHref, type MenuGroup } from "./menu";

const itemClass = (active: boolean) =>
  `flex items-center justify-between gap-2 rounded-md px-3 py-1 ${
    active
      ? "bg-menu-selected font-semibold text-menu-selected-text"
      : "hover:bg-menu-selected/60 hover:text-menu-selected-text"
  }`;

/** The grouped menu; marks the page the person is on (US-124). */
export function NavLinks({ groups, unread }: { groups: MenuGroup[]; unread: number }) {
  const pathname = usePathname();
  const active = activeHref(pathname, [
    "/app",
    ...groups.flatMap((g) => g.items.map((i) => i.href)),
  ]);
  const current = (href: string) => (href === active ? ("page" as const) : undefined);
  return (
    <nav aria-label="Main" className="flex flex-col gap-2.5 text-sm">
      <Link href="/app" aria-current={current("/app")} className={itemClass(active === "/app")}>
        <span className="flex items-center gap-2">
          <Icon name="home" />
          Home
        </span>
      </Link>
      {groups.map((g) => (
        <div key={g.label} className="flex flex-col gap-0.5">
          <h2 className="text-menu-selected-text flex items-center gap-2 px-3 py-0.5 font-semibold">
            <Icon name={g.icon} />
            {g.label}
          </h2>
          <ul className="flex flex-col pl-7">
            {g.items.map((i) => (
              <li key={i.href}>
                <Link
                  href={i.href}
                  aria-current={current(i.href)}
                  className={itemClass(i.href === active)}
                >
                  {i.label}
                  {i.href === "/app/notifications" && unread > 0 ? (
                    <span className="rounded-full bg-red-700 px-1.5 text-xs leading-5 font-semibold text-white">
                      {unread > 99 ? "99+" : unread}
                      <span className="sr-only"> unread</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** On small screens the menu opens over the page. The browser keeps the focus inside it. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label="Open the menu"
        onClick={() => dialog.current?.showModal()}
        className="hover:bg-menu-selected rounded-md p-1.5"
      >
        <Icon name="menu" className="size-6" />
      </button>
      <dialog
        ref={dialog}
        aria-label="Menu"
        // A click beside the menu, or on the page that is open already, closes it too.
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target === e.currentTarget || target.closest("a")) dialog.current?.close();
        }}
        className="bg-menu text-menu-text m-0 h-dvh max-h-none w-72 max-w-[85vw] backdrop:bg-black/50"
      >
        <div className="flex min-h-full flex-col">
          <button
            type="button"
            aria-label="Close the menu"
            onClick={() => dialog.current?.close()}
            className="hover:bg-menu-selected absolute top-3 right-3 rounded-md p-1.5"
          >
            <Icon name="close" />
          </button>
          {children}
        </div>
      </dialog>
    </>
  );
}
