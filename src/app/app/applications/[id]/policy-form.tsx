"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import type { AccessPolicy } from "@/modules/access-requests/rules";
import { saveAccessPolicyAction, type FormState } from "../actions";

/** Who may ask for this application and who approves (US-210). */
export function PolicyForm({
  id,
  policy,
  showManager,
  showOwner,
}: {
  id: string;
  policy: AccessPolicy;
  /** Whether the organisation has each kind of approval. */
  showManager: boolean;
  showOwner: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAccessPolicyAction, {});
  const box = (name: keyof AccessPolicy, label: string) => (
    <label className="flex items-center gap-2">
      <input type="checkbox" name={name} defaultChecked={policy[name]} />
      {label}
    </label>
  );
  return (
    <form action={action} className="flex flex-col gap-3 text-sm">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="id" value={id} />
      {box("requestable", "Employees can request this application")}
      {showManager ? box("managerApproval", "The employee's manager approves") : null}
      {showOwner ? box("ownerApproval", "The application owner or backup owner approves") : null}
      <p className="text-xs text-zinc-500">
        Approvers need a sign-in account and a role that can approve, such as Manager. When nobody
        can, or neither approval is chosen, an access administrator decides. Requests already sent
        keep their steps.
      </p>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save access policy"}
        </Button>
      </div>
    </form>
  );
}
