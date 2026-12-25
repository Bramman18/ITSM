"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import type { LicenceInput } from "@/modules/licences/fields";
import { LICENCE_TYPES, TYPE_LABELS } from "@/modules/licences/rules";
import {
  giveLicenceAction,
  giveLicenceToAllAction,
  saveLicenceAction,
  takeLicenceAction,
  type LicenceFormState,
} from "./actions";

type Option = { value: string; label: string };

function Problems({ state }: { state: LicenceFormState }) {
  if (state.error) return <Alert>{state.error}</Alert>;
  return state.fieldErrors ? <Alert>Check the highlighted fields.</Alert> : null;
}

/** Add (no id) or edit a licence. */
export function LicenceForm({
  id,
  licence,
  applications,
  showCosts,
}: {
  id?: string;
  licence?: Partial<LicenceInput>;
  applications: Option[];
  /** Whether the organisation records purchases. */
  showCosts: boolean;
}) {
  const [state, action, pending] = useActionState<LicenceFormState, FormData>(
    saveLicenceAction,
    {},
  );
  const stored = Object.fromEntries(
    Object.entries(licence ?? {}).map(([k, v]) => [k, v === null ? null : String(v)]),
  );
  const v: Partial<Record<string, string | null>> = state.values ?? stored;
  const err = state.fieldErrors ?? {};
  const text = (
    name: keyof LicenceInput,
    label: string,
    maxLength: number,
    more: { hint?: string; required?: boolean } = {},
  ) => (
    <TextField
      label={label}
      name={name}
      maxLength={maxLength}
      defaultValue={v[name]}
      error={err[name]}
      {...more}
    />
  );

  return (
    <form
      key={JSON.stringify(state.values ?? licence ?? null)}
      action={action}
      className="flex max-w-3xl flex-col gap-6"
    >
      <Problems state={state} />
      {id ? <input type="hidden" name="id" value={id} /> : null}

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Licence</legend>
        <SelectField
          label="Application"
          name="applicationId"
          options={applications}
          emptyLabel="Choose…"
          defaultValue={v.applicationId}
          error={err.applicationId}
        />
        {text("name", "Licence name", 120, {
          required: true,
          hint: "The plan or edition, such as “Business Premium”.",
        })}
        <SelectField
          label="Type"
          name="type"
          options={LICENCE_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] }))}
          defaultValue={v.type ?? "SUBSCRIPTION"}
          error={err.type}
        />
        {text("seats", "Number of seats", 7, {
          hint: "How many people may use it. Leave empty for no limit.",
        })}
        <TextField
          label="Starts on"
          name="startDate"
          type="date"
          defaultValue={v.startDate}
          error={err.startDate}
        />
        <TextField
          label="Ends or renews on"
          name="endDate"
          type="date"
          defaultValue={v.endDate}
          error={err.endDate}
          hint="The last day it is valid. After renewing, enter the new day."
        />
        <div className="sm:col-span-2">
          {text("notes", "Notes", 500, {
            hint: "Do not write licence keys or passwords here.",
          })}
        </div>
      </fieldset>

      {showCosts ? (
        <fieldset className="grid gap-5 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold">Purchase</legend>
          {text("supplier", "Supplier", 120)}
          {text("orderNumber", "Order number", 80)}
          {text("cost", "Cost", 13, { hint: "The total for all seats and the whole period." })}
          {text("currency", "Currency", 3, { hint: "Three letters, such as USD, EUR or INR." })}
        </fieldset>
      ) : null}

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : id ? "Save licence" : "Add licence"}
        </Button>
      </div>
    </form>
  );
}

export function GiveForm({
  licenceId,
  employees,
  full,
}: {
  licenceId: string;
  employees: Option[];
  /** No free seats: giving more is allowed, but should not happen unnoticed. */
  full: boolean;
}) {
  const [state, action, pending] = useActionState<LicenceFormState, FormData>(
    giveLicenceAction,
    {},
  );
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex max-w-md flex-col gap-4"
    >
      <Problems state={state} />
      <input type="hidden" name="licenceId" value={licenceId} />
      <SelectField
        label="Give it to"
        name="employeeId"
        options={employees}
        emptyLabel="Choose…"
        defaultValue={state.values?.employeeId}
        error={state.fieldErrors?.employeeId}
        hint={full ? "No seats are free. You would use more than you bought." : undefined}
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Give licence"}
        </Button>
      </div>
    </form>
  );
}

const small =
  "rounded-md border border-zinc-300 bg-surface px-3 py-1.5 font-medium hover:border-brand disabled:opacity-60 dark:border-zinc-700";

export function GiveToAllForm({ licenceId, count }: { licenceId: string; count: number }) {
  const [state, action, pending] = useActionState<LicenceFormState, FormData>(
    giveLicenceToAllAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col items-start gap-3">
      <Problems state={state} />
      <input type="hidden" name="licenceId" value={licenceId} />
      <button type="submit" disabled={pending} className={small}>
        {pending ? "Saving…" : count === 1 ? "Give it to this person" : `Give it to all ${count}`}
      </button>
    </form>
  );
}

export function TakeForm({
  licenceId,
  assignmentId,
  name,
}: {
  licenceId: string;
  assignmentId: string;
  name: string;
}) {
  const [state, action, pending] = useActionState<LicenceFormState, FormData>(
    takeLicenceAction,
    {},
  );
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="licenceId" value={licenceId} />
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`Take the licence back from ${name}`}
        className="text-link hover:underline disabled:opacity-60"
      >
        {pending ? "Saving…" : "Take back"}
      </button>
      {state.error ? <span className="text-xs text-red-600">{state.error}</span> : null}
    </form>
  );
}
