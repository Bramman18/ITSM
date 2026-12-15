"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import { changeTenantStatusAction, type StatusState } from "../actions";

export function StatusForm({
  tenantId,
  action,
}: {
  tenantId: string;
  action: "suspend" | "reactivate";
}) {
  const [state, formAction, pending] = useActionState<StatusState, FormData>(
    changeTenantStatusAction,
    {},
  );
  const suspend = action === "suspend";

  return (
    <form action={formAction} className="flex flex-col gap-3">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="tenantId" value={tenantId} />
      <input type="hidden" name="action" value={action} />
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Reason (recorded in the audit log)</span>
        <textarea
          name="reason"
          required
          minLength={5}
          maxLength={500}
          rows={2}
          className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700"
        />
      </label>
      <div>
        <Button
          type="submit"
          disabled={pending}
          className={suspend ? "bg-red-600 hover:bg-red-700" : "bg-green-700 hover:bg-green-800"}
        >
          {pending ? "Saving…" : suspend ? "Suspend tenant" : "Reactivate tenant"}
        </Button>
      </div>
      {suspend ? (
        <p className="text-xs text-zinc-500">
          Members are signed out of this tenant immediately and cannot work in it until it is
          reactivated. No data is deleted.
        </p>
      ) : null}
    </form>
  );
}
