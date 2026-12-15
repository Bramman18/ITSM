import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { Alert, AuthCard } from "@/components/ui";
import { describePasswordLink } from "@/modules/platform/auth/service";
import { SetPasswordForm } from "../set-password/set-password-form";
import { resetPasswordAction } from "./actions";

export const metadata: Metadata = { title: "Reset your password" };

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <AuthCard title="Reset your password" subtitle="Choose a new password for your Nexora account.">
      <Suspense fallback={<p className="text-sm text-zinc-500">Checking your link…</p>}>
        <ResetPasswordContent searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function ResetPasswordContent({
  searchParams,
}: {
  searchParams: PageProps<"/reset-password">["searchParams"];
}) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" ? raw : "";
  await io(); // link expiry depends on the current time
  const link = token ? await describePasswordLink(token, "PASSWORD_RESET") : null;

  if (!link) {
    return (
      <div className="flex flex-col gap-4">
        <Alert>This link is invalid, has expired, or has already been used.</Alert>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Reset links work once and expire after 1 hour.{" "}
          <Link className="underline" href="/forgot-password">
            Request a new link
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Account: <span className="font-medium">{link.email}</span>
      </p>
      <SetPasswordForm
        token={token}
        email={link.email}
        action={resetPasswordAction}
        submitLabel="Save new password"
      />
      <p className="text-xs text-zinc-500">You will be signed out on all devices.</p>
    </div>
  );
}
