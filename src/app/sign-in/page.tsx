import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert, AuthCard } from "@/components/ui";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <AuthCard title="Sign in" subtitle="Use your Nexora account.">
      <div className="flex flex-col gap-4">
        <Suspense fallback={null}>
          <PasswordSetNotice searchParams={searchParams} />
        </Suspense>
        <SignInForm />
      </div>
    </AuthCard>
  );
}

async function PasswordSetNotice({
  searchParams,
}: {
  searchParams: PageProps<"/sign-in">["searchParams"];
}) {
  const { password } = await searchParams;
  return password === "set" ? (
    <Alert tone="info">Your password is set. Sign in to continue.</Alert>
  ) : null;
}
