"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState } from "react";
import { Alert } from "@/components/ui";
import type { FormState } from "./actions";

const TABS = [
  { href: "/app/organisation", label: "Profile" },
  { href: "/app/organisation/departments", label: "Departments" },
  { href: "/app/organisation/locations", label: "Locations" },
];

/** Profile / Departments / Locations switcher shown on every organisation page. */
export function OrgTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Organisation"
      className="flex gap-1 border-b border-zinc-200 dark:border-zinc-800"
    >
      {TABS.map((tab) => {
        const active =
          tab.href === "/app/organisation" ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              active
                ? "border-blue-600 font-medium text-blue-700 dark:text-blue-300"
                : "border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** A remove button that asks for confirmation and shows why removal was refused. */
export function DeleteForm({
  id,
  action,
  label,
  confirmText,
}: {
  id: string;
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  label: string;
  confirmText: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!window.confirm(confirmText)) e.preventDefault();
      }}
      className="flex flex-col items-start gap-3"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:border-red-600 disabled:opacity-60 dark:border-red-900 dark:text-red-300"
      >
        {pending ? "Removing…" : label}
      </button>
    </form>
  );
}

/**
 * Banner at the top of an edit form: the error from the last submit, else "saved", else
 * the page's own notice (e.g. "added"). A notice is hidden once a submit fails.
 */
export function FormBanner({
  state,
  savedText,
  notice,
}: {
  state: FormState;
  savedText?: string;
  notice?: string;
}) {
  if (state.error) return <Alert>{state.error}</Alert>;
  if (state.fieldErrors) return null;
  if (state.saved && savedText) return <Alert tone="info">{savedText}</Alert>;
  if (notice) return <Alert tone="info">{notice}</Alert>;
  return null;
}
