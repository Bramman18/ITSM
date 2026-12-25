import Link from "next/link";
import type { ReactNode } from "react";

/** Standard content area for signed-in pages: optional back link, title and actions. */
export function PageShell({
  title,
  back,
  actions,
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-6 py-10">
      <div className="flex flex-col gap-1">
        {back ? (
          <Link href={back.href} className="text-link text-sm hover:underline">
            ← {back.label}
          </Link>
        ) : null}
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {actions}
        </div>
      </div>
      {children}
    </main>
  );
}

const dateTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function formatDateTime(d: Date): string {
  return `${dateTime.format(d)} UTC`;
}

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

/** A calendar date, stored as midnight UTC. */
export const formatDay = (d: Date): string => day.format(d);

export const secondaryLinkClass =
  "rounded-md border border-zinc-300 bg-surface px-4 py-2 text-sm font-medium hover:border-brand dark:border-zinc-700";

export const primaryLinkClass =
  "rounded-md bg-brand px-4 py-2 text-sm font-medium text-on-brand hover:bg-brand-strong";
