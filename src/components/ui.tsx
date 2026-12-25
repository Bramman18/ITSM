import type { ComponentProps, ReactNode } from "react";

/** Minimal shared UI primitives. A fuller design system comes with Phase 3 (UI/UX). */

export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="bg-surface w-full max-w-sm rounded-lg border border-zinc-200 p-8 shadow-sm dark:border-zinc-800">
        <p className="text-link text-xs font-medium tracking-widest uppercase">Nexora</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? (
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{subtitle}</p>
        ) : null}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <input
        className="bg-surface focus:border-brand focus:ring-brand/20 rounded-md border border-zinc-300 px-3 py-2 outline-none focus:ring-2 dark:border-zinc-700"
        {...input}
      />
      {hint ? <span className="text-xs text-zinc-500">{hint}</span> : null}
    </label>
  );
}

export function Button({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      className={`bg-brand text-on-brand hover:bg-brand-strong rounded-md px-4 py-2 text-sm font-medium disabled:opacity-60 ${className}`}
      {...props}
    />
  );
}

export function Alert({
  children,
  tone = "error",
}: {
  children: ReactNode;
  tone?: "error" | "info";
}) {
  const styles =
    tone === "error"
      ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
      : "border-brand-line bg-brand-soft text-brand-ink";
  return (
    <div role="alert" className={`rounded-md border px-3 py-2 text-sm ${styles}`}>
      {children}
    </div>
  );
}
