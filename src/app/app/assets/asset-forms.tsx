"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import type { AssetInput } from "@/modules/assets/fields";
import {
  ASSET_STATUSES,
  CATEGORY_LABELS,
  FIRST_STATUSES,
  NOTE_MAX,
  STATUS_LABELS,
  keepsHolder,
  type AssetStatus,
} from "@/modules/assets/rules";
import {
  changeStatusAction,
  handOverAction,
  saveAssetAction,
  type AssetFormState,
} from "./actions";

type Option = { value: string; label: string };

function Problems({ state }: { state: AssetFormState }) {
  if (state.error) return <Alert>{state.error}</Alert>;
  return state.fieldErrors ? <Alert>Check the highlighted fields.</Alert> : null;
}

/** Add (no id) or edit an asset. */
export function AssetForm({
  id,
  asset,
  departments,
  locations,
  showPurchase,
}: {
  id?: string;
  asset?: Partial<AssetInput>;
  departments: Option[];
  locations: Option[];
  /** Whether the organisation records purchases and warranties. */
  showPurchase: boolean;
}) {
  const [state, action, pending] = useActionState<AssetFormState, FormData>(saveAssetAction, {});
  const v: Partial<Record<string, string | null>> = state.values ?? asset ?? {};
  const err = state.fieldErrors ?? {};
  const text = (
    name: keyof AssetInput,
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
  const day = (name: keyof AssetInput, label: string) => (
    <TextField label={label} name={name} type="date" defaultValue={v[name]} error={err[name]} />
  );

  return (
    <form
      key={JSON.stringify(state.values ?? asset ?? null)}
      action={action}
      className="flex max-w-3xl flex-col gap-6"
    >
      <Problems state={state} />
      {id ? <input type="hidden" name="id" value={id} /> : null}

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Equipment</legend>
        {text("tag", "Asset tag", 40, {
          required: true,
          hint: "Your own number for it, usually on a sticker, such as LT-0042.",
        })}
        <SelectField
          label="Category"
          name="category"
          options={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))}
          emptyLabel="Choose…"
          defaultValue={v.category}
          error={err.category}
        />
        {text("manufacturer", "Manufacturer", 80)}
        {text("model", "Model", 120)}
        {text("serialNumber", "Serial number", 80)}
        {id ? null : (
          <SelectField
            label="Status"
            name="status"
            options={FIRST_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
            defaultValue={v.status ?? "IN_STOCK"}
            error={err.status}
            hint="Choose “In use” for shared equipment such as printers and servers."
          />
        )}
        <SelectField
          label="Department"
          name="departmentId"
          options={departments}
          emptyLabel="— None —"
          defaultValue={v.departmentId}
          error={err.departmentId}
        />
        <SelectField
          label="Location"
          name="locationId"
          options={locations}
          emptyLabel="— None —"
          defaultValue={v.locationId}
          error={err.locationId}
        />
        <div className="sm:col-span-2">{text("notes", "Notes", 500)}</div>
      </fieldset>

      {showPurchase ? (
        <fieldset className="grid gap-5 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-semibold">Purchase and warranty</legend>
          {text("supplier", "Supplier", 120)}
          {text("orderNumber", "Order number", 80)}
          {day("purchaseDate", "Purchase date")}
          {day("warrantyEnd", "Warranty ends")}
          {text("purchaseCost", "Cost", 13)}
          {text("currency", "Currency", 3, { hint: "Three letters, such as USD, EUR or INR." })}
        </fieldset>
      ) : null}

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : id ? "Save equipment" : "Add equipment"}
        </Button>
      </div>
    </form>
  );
}

function Hidden({ assetId, seen }: { assetId: string; seen: string }) {
  return (
    <>
      <input type="hidden" name="assetId" value={assetId} />
      <input type="hidden" name="seen" value={seen} />
    </>
  );
}

/** Give the asset to an employee, or to the next one. */
export function HandOverForm({
  assetId,
  seen,
  employees,
  today,
  hasHolder,
}: {
  assetId: string;
  /** The state shown on the page; an outdated one is refused. */
  seen: string;
  employees: Option[];
  today: string;
  hasHolder: boolean;
}) {
  const [state, action, pending] = useActionState<AssetFormState, FormData>(handOverAction, {});
  const err = state.fieldErrors ?? {};
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex flex-col gap-4"
    >
      <h3 className="text-sm font-semibold">
        {hasHolder ? "Hand on to somebody else" : "Hand over to an employee"}
      </h3>
      <Problems state={state} />
      <Hidden assetId={assetId} seen={seen} />
      <SelectField
        label="Employee"
        name="employeeId"
        options={employees}
        emptyLabel="Choose…"
        defaultValue={state.values?.employeeId}
        error={err.employeeId}
      />
      <TextField
        label="Received on"
        name="date"
        type="date"
        required
        defaultValue={state.values?.date ?? today}
        error={err.date}
        hint="Choose an earlier day for equipment they have had for longer."
      />
      <TextField
        label="Note"
        name="note"
        maxLength={NOTE_MAX}
        defaultValue={state.values?.note}
        error={err.note}
        hint="For example “with charger and bag”."
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Hand over"}
        </Button>
      </div>
    </form>
  );
}

/** Take back, repair, report lost, retire or bring back into use. */
export function StatusForm({
  assetId,
  seen,
  status,
  holder,
}: {
  assetId: string;
  seen: string;
  status: AssetStatus;
  /** Who has it now, if anybody. */
  holder: string | null;
}) {
  const [state, action, pending] = useActionState<AssetFormState, FormData>(changeStatusAction, {});
  const err = state.fieldErrors ?? {};
  const label = (s: AssetStatus) => {
    if (!holder) return STATUS_LABELS[s];
    if (s === "IN_STOCK") return "Returned, in stock";
    return keepsHolder(s) ? `${STATUS_LABELS[s]} (stays with ${holder})` : STATUS_LABELS[s];
  };
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex flex-col gap-4"
    >
      <h3 className="text-sm font-semibold">
        {holder ? "Take back or change status" : "Change status"}
      </h3>
      <Problems state={state} />
      <Hidden assetId={assetId} seen={seen} />
      <SelectField
        label="New status"
        name="status"
        options={ASSET_STATUSES.filter((s) => s !== status).map((s) => ({
          value: s,
          label: label(s),
        }))}
        emptyLabel="Choose…"
        defaultValue={state.values?.status}
        error={err.status}
      />
      <TextField
        label="Note"
        name="note"
        maxLength={NOTE_MAX}
        defaultValue={state.values?.note}
        error={err.note}
        hint="Needed for lost and retired equipment: what happened to it."
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Change status"}
        </Button>
      </div>
    </form>
  );
}
