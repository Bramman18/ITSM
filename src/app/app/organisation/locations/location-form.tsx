"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui";
import { saveLocationAction, type FormState } from "../actions";
import { FormBanner } from "../org-client";

export interface LocationValues {
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
}

/** Create (no id) or edit a location. */
export function LocationForm({
  id,
  location,
  notice,
  countries,
}: {
  id?: string;
  location?: LocationValues;
  /** Shown above the form until a submit fails, e.g. "Location added." */
  notice?: string;
  countries: { value: string; label: string }[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveLocationAction, {});
  const v = state.values ?? location;
  const err = state.fieldErrors ?? {};

  return (
    <form
      key={JSON.stringify(state.values ?? location ?? null)}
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
        hint="e.g. Chennai head office, London data centre."
      />
      <TextField
        label="Address line 1"
        name="addressLine1"
        maxLength={200}
        defaultValue={v?.addressLine1}
        error={err.addressLine1}
      />
      <TextField
        label="Address line 2"
        name="addressLine2"
        maxLength={200}
        defaultValue={v?.addressLine2}
        error={err.addressLine2}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="City"
          name="city"
          maxLength={120}
          defaultValue={v?.city}
          error={err.city}
        />
        <TextField
          label="State / region"
          name="region"
          maxLength={120}
          defaultValue={v?.region}
          error={err.region}
        />
        <TextField
          label="Postal code"
          name="postalCode"
          maxLength={20}
          defaultValue={v?.postalCode}
          error={err.postalCode}
        />
        <SelectField
          label="Country"
          name="country"
          options={countries}
          emptyLabel="Not set"
          defaultValue={v?.country}
          error={err.country}
        />
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : id ? "Save location" : "Add location"}
        </Button>
      </div>
    </form>
  );
}
