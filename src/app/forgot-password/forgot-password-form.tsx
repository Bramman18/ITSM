"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import { forgotPasswordAction, type ForgotPasswordState } from "./actions";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<ForgotPasswordState, FormData>(
    forgotPasswordAction,
    {},
  );

  if (state.sent) {
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="info">
          If an account exists for that email, we have sent a link to reset the password. It expires
          in 1 hour.
        </Alert>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          No email after a few minutes? Check your spam folder, or ask your administrator.
        </p>
        <Link className="text-sm text-blue-600 hover:underline" href="/sign-in">
          ← Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : "Send reset link"}
      </Button>
      <Link className="text-sm text-blue-600 hover:underline" href="/sign-in">
        ← Back to sign in
      </Link>
    </form>
  );
}
