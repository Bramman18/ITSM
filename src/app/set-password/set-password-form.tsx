"use client";

import { useActionState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import { PASSWORD_MIN_LENGTH } from "@/modules/platform/auth/password-rules";
import type { SetPasswordState } from "./actions";

/** New-password form shared by the set-up (invitation) and reset pages. */
export function SetPasswordForm({
  token,
  email,
  action: submit,
  submitLabel = "Set password",
}: {
  token: string;
  email: string;
  action: (state: SetPasswordState, formData: FormData) => Promise<SetPasswordState>;
  submitLabel?: string;
}) {
  const [state, action, pending] = useActionState<SetPasswordState, FormData>(submit, {});

  return (
    <form action={action} className="flex flex-col gap-4">
      {state.errors?.length ? (
        <Alert>
          <ul className="list-inside list-disc">
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <input type="hidden" name="token" value={token} />
      {/* Lets password managers save the new password against the right account. */}
      <input type="hidden" name="username" autoComplete="username" value={email} />
      <Field
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        required
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`}
      />
      <Field
        label="Confirm password"
        name="confirm"
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        required
      />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
