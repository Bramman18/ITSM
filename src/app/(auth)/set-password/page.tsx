import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, AuthCard } from "@/components/ui";
import { describeSetupLink } from "@/modules/platform/auth/service";
import { setPasswordAction } from "./actions";
import { SetPasswordForm } from "./set-password-form";

export const metadata: Metadata = { title: "Set your password" };

export default function SetPasswordPage({ searchParams }: PageProps<"/set-password">) {
  return (
    <AuthCard title="Set your password" subtitle="Choose the password for your Nexora account.">
      <Suspense fallback={<p className="text-sm text-zinc-500">Checking your link…</p>}>
        <SetPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function SetPasswordContent({
  searchParams,
}: {
  searchParams: PageProps<"/set-password">["searchParams"];
}) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  await io(); // link expiry depends on the current time
  const link = token ? await describeSetupLink(token) : null;

  if (!link) {
    return (
      <div className="flex flex-col gap-4">
        <Alert>This link is invalid, has expired, or has already been used.</Alert>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Ask your administrator for a new link, or{" "}
          <Link className="underline" href="/sign-in">
            sign in
          </Link>{" "}
          if you have already set your password.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Account: <span className="font-medium">{link.email}</span>
      </p>
      <SetPasswordForm token={token} email={link.email} action={setPasswordAction} />
    </div>
  );
}
