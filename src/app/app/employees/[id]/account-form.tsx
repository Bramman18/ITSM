"use client";

import { useActionState } from "react";
import { SelectField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import { linkAccountAction, type FormState } from "../actions";

/** Choose which sign-in account belongs to this employee (US-209). */
export function AccountForm({
  employeeId,
  options,
  linked,
  suggested,
}: {
  employeeId: string;
  options: { value: string; label: string }[];
  linked: string | null;
  /** An account with the employee's work email; chosen in the list but not saved yet. */
  suggested: string | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(linkAccountAction, {});
  return (
    <form action={action} className="flex max-w-xl flex-col gap-3">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="id" value={employeeId} />
      <SelectField
        label="Account"
        name="userId"
        options={options}
        emptyLabel="— Not linked —"
        defaultValue={linked ?? suggested}
        hint={
          !linked && suggested
            ? "This account has the same email. Save to link it."
            : "People you have invited and who are not linked to another employee."
        }
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save account"}
        </Button>
      </div>
    </form>
  );
}
