"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import { changeMemberAction, type MemberChangeState } from "../actions";

/** Suspend, reactivate or remove a member (US-121). A reason is always required. */
export function MemberStatusForm({
  userId,
  name,
  suspended,
}: {
  userId: string;
  name: string;
  suspended: boolean;
}) {
  const [state, formAction, pending] = useActionState<MemberChangeState, FormData>(
    changeMemberAction,
    {},
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="userId" value={userId} />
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
      <div className="flex flex-wrap gap-3">
        {suspended ? (
          <Button
            type="submit"
            name="change"
            value="reactivate"
            disabled={pending}
            className="bg-green-700 hover:bg-green-800"
          >
            Reactivate
          </Button>
        ) : (
          <Button
            type="submit"
            name="change"
            value="suspend"
            disabled={pending}
            className="bg-amber-600 hover:bg-amber-700"
          >
            Suspend
          </Button>
        )}
        <Button
          type="submit"
          name="change"
          value="remove"
          disabled={pending}
          className="bg-red-600 hover:bg-red-700"
          onClick={(e) => {
            if (!confirm(`Remove ${name} from this organisation? Their roles are deleted.`)) {
              e.preventDefault();
            }
          }}
        >
          Remove from organisation
        </Button>
      </div>
      <p className="text-xs text-zinc-500">
        {suspended
          ? "Reactivating restores the roles they had."
          : "Suspending stops their access to this organisation at once and keeps their roles for later. Removing deletes their membership and roles."}{" "}
        Their history is kept either way.
      </p>
    </form>
  );
}
