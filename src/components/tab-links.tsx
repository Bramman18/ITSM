import Link from "next/link";

/** Links that switch between views of one area; the active one is underlined. */
export function TabLinks({
  label,
  tabs,
  active,
}: {
  label: string;
  tabs: { href: string; label: string }[];
  active: string;
}) {
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap gap-4 border-b border-zinc-200 text-sm dark:border-zinc-800"
    >
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === active ? "page" : undefined}
          className={`-mb-px border-b-2 px-1 py-2 ${
            t.href === active
              ? "border-blue-600 font-medium text-blue-700 dark:text-blue-300"
              : "border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
