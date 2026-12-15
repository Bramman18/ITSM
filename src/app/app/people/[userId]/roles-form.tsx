"use client";

import { useActionState } from "react";
import { Alert, Button } from "@/components/ui";
import { setRolesAction, type RolesState } from "../actions";
import { RoleCheckboxes, type RoleOption } from "../role-checkboxes";

export function RolesForm({
  userId,
  roles,
  selected,
}: {
  userId: string;
  roles: RoleOption[];
  selected: string[];
}) {
  const [state, action, pending] = useActionState<RolesState, FormData>(setRolesAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.saved ? (
        <Alert tone="info">Roles saved. They apply from the person&apos;s next page load.</Alert>
      ) : null}
      <input type="hidden" name="userId" value={userId} />
      {/* key: start from the saved roles again whenever they change */}
      <RoleCheckboxes key={selected.join()} roles={roles} selected={selected} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save roles"}
        </Button>
      </div>
    </form>
  );
}
