"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui";
import { saveDepartmentAction, type FormState } from "../actions";
import { FormBanner } from "../org-client";

export interface DepartmentValues {
  name: string;
  code: string | null;
  costCentre: string | null;
  parentId: string | null;
}

/** Create (no id) or edit a department. `parents` already excludes the department's own subtree. */
export function DepartmentForm({
  id,
  department,
  notice,
  parents,
}: {
  id?: string;
  department?: DepartmentValues;
  /** Shown above the form until a submit fails, e.g. "Department added." */
  notice?: string;
  parents: { value: string; label: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveDepartmentAction, {});
  const v = state.values ?? department;
  const err = state.fieldErrors ?? {};

  return (
    <form
      key={JSON.stringify(state.values ?? department ?? null)}
      action={action}
      className="flex max-w-2xl flex-col gap-5"
    >
      <FormBanner state={state} notice={notice} />
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <TextField
        label="Name"
        name="name"
        required
        maxLength={120}
        defaultValue={v?.name}
        error={err.name}
      />
      <SelectField
        label="Part of"
        name="parentId"
        options={parents}
        emptyLabel="— Top level —"
        defaultValue={v?.parentId}
        error={err.parentId}
        hint="Choose a parent to nest this department under it."
      />
      <TextField
        label="Code"
        name="code"
        maxLength={20}
        defaultValue={v?.code}
        error={err.code}
        hint="A short reference, e.g. FIN."
      />
      <TextField
        label="Cost centre"
        name="costCentre"
        maxLength={40}
        defaultValue={v?.costCentre}
        error={err.costCentre}
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : id ? "Save department" : "Add department"}
        </Button>
      </div>
    </form>
  );
}
