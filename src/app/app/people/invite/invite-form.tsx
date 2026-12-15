"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { inviteAction, type InviteState } from "../actions";
import { RoleCheckboxes, type RoleOption } from "../role-checkboxes";

export function InviteForm({ roles }: { roles: RoleOption[] }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteAction, {});
  const v = state.values;
  const err = state.fieldErrors ?? {};

  return (
    // key: remount after each response so default values reflect what was submitted.
    <form key={JSON.stringify(v ?? null)} action={action} className="flex max-w-2xl flex-col gap-5">
      <TextInput
        label="Full name"
        name="displayName"
        defaultValue={v?.displayName}
        error={err.displayName}
      />
      <TextInput
        label="Work email"
        name="email"
        type="email"
        defaultValue={v?.email}
        error={err.email}
        hint="New people get a link to set their password. People who already use Nexora keep their password and are told about the new access."
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Roles</legend>
        <RoleCheckboxes roles={roles} selected={v?.roles ?? ["employee"]} />
        {err.roles ? <span className="text-xs text-red-600">{err.roles}</span> : null}
      </fieldset>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send invitation"}
        </Button>
      </div>
    </form>
  );
}

function TextInput({
  label,
  name,
  type = "text",
  defaultValue,
  error,
  hint,
}: {
  label: string;
  name: string;
  type?: string;
  defaultValue?: string;
  error?: string;
  hint?: string;
}) {
  const id = `field-${name}`;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        required
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note`}
        className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 aria-invalid:border-red-500 dark:border-zinc-700"
      />
      {error ? (
        <span id={`${id}-note`} className="text-xs text-red-600">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-note`} className="text-xs text-zinc-500">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
