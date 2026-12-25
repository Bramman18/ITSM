"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import { saveEmployeeAction, type FormState } from "./actions";
import { STATUS_LABELS, TYPE_LABELS, options } from "./employee-ui";

type Option = { value: string; label: string };

export type EmployeeValues = Record<
  | "employeeNumber"
  | "firstName"
  | "lastName"
  | "workEmail"
  | "jobTitle"
  | "employmentType"
  | "status"
  | "startDate"
  | "exitDate"
  | "departmentId"
  | "locationId"
  | "managerId",
  string | null
>;

/** Add (no id) or edit an employee. `managers` already excludes the employee themself. */
export function EmployeeForm({
  id,
  employee,
  notice,
  departments,
  locations,
  managers,
  offerChecklist = false,
}: {
  id?: string;
  employee?: EmployeeValues;
  /** Shown above the form until a submit fails, e.g. "Employee added." */
  notice?: string;
  departments: Option[];
  locations: Option[];
  /** null when the organisation does not have managers and reporting lines. */
  managers: Option[] | null;
  /** Ask whether to start the joining checklist (new employees only). */
  offerChecklist?: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveEmployeeAction, {});
  const v = state.values ?? employee;
  const err = state.fieldErrors ?? {};

  return (
    <form
      key={JSON.stringify(state.values ?? employee ?? null)}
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
        <legend className="mb-3 text-sm font-semibold">Person</legend>
        <TextField
          label="First name"
          name="firstName"
          required
          maxLength={80}
          defaultValue={v?.firstName}
          error={err.firstName}
        />
        <TextField
          label="Last name"
          name="lastName"
          required
          maxLength={80}
          defaultValue={v?.lastName}
          error={err.lastName}
        />
        <TextField
          label="Employee ID"
          name="employeeNumber"
          required
          maxLength={40}
          defaultValue={v?.employeeNumber}
          error={err.employeeNumber}
          hint="Your organisation's own ID, e.g. EMP-0042."
        />
        <TextField
          label="Work email"
          name="workEmail"
          type="email"
          maxLength={254}
          defaultValue={v?.workEmail}
          error={err.workEmail}
        />
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Job</legend>
        <TextField
          label="Job title"
          name="jobTitle"
          maxLength={120}
          defaultValue={v?.jobTitle}
          error={err.jobTitle}
        />
        <SelectField
          label="Employment type"
          name="employmentType"
          options={options(TYPE_LABELS)}
          defaultValue={v?.employmentType ?? "FULL_TIME"}
          error={err.employmentType}
        />
        <SelectField
          label="Department"
          name="departmentId"
          options={departments}
          emptyLabel="— None —"
          defaultValue={v?.departmentId}
          error={err.departmentId}
        />
        <SelectField
          label="Location"
          name="locationId"
          options={locations}
          emptyLabel="— None —"
          defaultValue={v?.locationId}
          error={err.locationId}
        />
        {managers ? (
          <SelectField
            label="Manager"
            name="managerId"
            options={managers}
            emptyLabel="— None —"
            defaultValue={v?.managerId}
            error={err.managerId}
            hint="Only people who have not left can be chosen."
          />
        ) : null}
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Employment</legend>
        <SelectField
          label="Status"
          name="status"
          options={options(STATUS_LABELS)}
          defaultValue={v?.status ?? "ACTIVE"}
          error={err.status}
        />
        <TextField
          label="Start date"
          name="startDate"
          type="date"
          required
          defaultValue={v?.startDate}
          error={err.startDate}
        />
        <TextField
          label="Exit date"
          name="exitDate"
          type="date"
          defaultValue={v?.exitDate}
          error={err.exitDate}
          hint="Only when the status is Left."
        />
      </fieldset>

      {offerChecklist ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="startChecklist"
            value="yes"
            defaultChecked={state.values ? state.values.startChecklist === "yes" : true}
            className="mt-1"
          />
          <span>
            Start the joining checklist
            <span className="block text-xs text-zinc-500">
              Managers and IT are notified about their tasks. Untick it for people who already work
              here.
            </span>
          </span>
        </label>
      ) : null}

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : id ? "Save employee" : "Add employee"}
        </Button>
      </div>
    </form>
  );
}
