"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import type { ApplicationInput } from "@/modules/applications/service";
import { saveApplicationAction, type FormState } from "./actions";
import { CATEGORY_LABELS, CRITICALITY_LABELS, STATUS_LABELS } from "./application-ui";

type Option = { value: string; label: string };
const options = (labels: Record<string, string>): Option[] =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Add (no id) or edit an application. */
export function ApplicationForm({
  id,
  application,
  notice,
  employees,
}: {
  id?: string;
  application?: ApplicationInput;
  /** Shown above the form until a submit fails, e.g. "Application added." */
  notice?: string;
  /** Who can be chosen as owner; null when the organisation does not have owners. */
  employees: Option[] | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveApplicationAction, {});
  const v: Partial<Record<keyof ApplicationInput, string | null>> | undefined =
    state.values ?? application;
  const err = state.fieldErrors ?? {};

  return (
    <form
      key={JSON.stringify(state.values ?? application ?? null)}
      action={action}
      className="flex max-w-3xl flex-col gap-6"
    >
      {state.error ? (
        <Alert>{state.error}</Alert>
      ) : state.fieldErrors ? (
        <Alert>Check the highlighted fields.</Alert>
      ) : notice ? (
        <Alert tone="info">{notice}</Alert>
      ) : null}
      {id ? <input type="hidden" name="id" value={id} /> : null}

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Application</legend>
        <TextField
          label="Name"
          name="name"
          required
          maxLength={120}
          defaultValue={v?.name}
          error={err.name}
        />
        <TextField
          label="Vendor"
          name="vendor"
          maxLength={120}
          defaultValue={v?.vendor}
          error={err.vendor}
        />
        <div className="sm:col-span-2">
          <TextField
            label="Description"
            name="description"
            maxLength={500}
            defaultValue={v?.description}
            error={err.description}
            hint="What people use it for."
          />
        </div>
        <SelectField
          label="Category"
          name="category"
          options={options(CATEGORY_LABELS)}
          defaultValue={v?.category ?? "OTHER"}
          error={err.category}
        />
        <TextField
          label="Web address"
          name="url"
          type="url"
          maxLength={500}
          defaultValue={v?.url}
          error={err.url}
          hint="Where people sign in, starting with https://."
        />
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">
          {employees ? "Responsibility" : "Status"}
        </legend>
        {employees ? (
          <>
            {" "}
            <SelectField
              label="Owner"
              name="ownerId"
              options={employees}
              emptyLabel="— None —"
              defaultValue={v?.ownerId}
              error={err.ownerId}
              hint="The employee who answers for who may use it."
            />
            <SelectField
              label="Backup owner"
              name="backupOwnerId"
              options={employees}
              emptyLabel="— None —"
              defaultValue={v?.backupOwnerId}
              error={err.backupOwnerId}
              hint="Stands in when the owner is away."
            />
          </>
        ) : null}
        <SelectField
          label="Criticality"
          name="criticality"
          options={options(CRITICALITY_LABELS)}
          defaultValue={v?.criticality ?? "MEDIUM"}
          error={err.criticality}
          hint="How badly the organisation is affected if it stops working."
        />
        <SelectField
          label="Status"
          name="status"
          options={options(STATUS_LABELS)}
          defaultValue={v?.status ?? "ACTIVE"}
          error={err.status}
          hint="Retired applications are kept but hidden from the list."
        />
      </fieldset>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : id ? "Save application" : "Add application"}
        </Button>
      </div>
    </form>
  );
}
