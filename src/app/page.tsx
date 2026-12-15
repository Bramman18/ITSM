const MODULES = [
  "Organisation",
  "Employees",
  "Identity & Access",
  "IT Assets",
  "Software",
  "CMDB",
  "Service Management",
  "Cybersecurity",
  "Cloud & Network",
  "Automation",
  "Integrations",
  "Reports",
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-10 px-6 py-16">
      <header className="flex flex-col gap-3">
        <p className="text-sm font-medium tracking-widest text-blue-600 uppercase">Nexora</p>
        <h1 className="text-4xl font-semibold tracking-tight">
          One platform to understand, manage, secure and automate your IT environment.
        </h1>
        <p className="max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
          Organisation management, identity and access governance, IT assets, ITSM, CMDB and
          cybersecurity intelligence — in one multi-tenant platform.
        </p>
      </header>

      <section aria-labelledby="modules-heading" className="flex flex-col gap-4">
        <h2 id="modules-heading" className="text-sm font-medium text-zinc-500">
          Planned modules
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {MODULES.map((m) => (
            <li
              key={m}
              className="rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800"
            >
              {m}
            </li>
          ))}
        </ul>
      </section>

      <footer className="text-sm text-zinc-500">
        <a className="font-medium text-blue-600 underline" href="/sign-in">
          Sign in
        </a>{" "}
        · Development build ·{" "}
        <a className="underline" href="/api/health">
          System health
        </a>
      </footer>
    </main>
  );
}
