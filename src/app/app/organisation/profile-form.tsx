"use client";

import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui";
import { updateProfileAction, type FormState } from "./actions";
import { FormBanner } from "./org-client";

export interface ProfileValues {
  name: string;
  legalName: string | null;
  industry: string | null;
  country: string | null;
  timezone: string;
}

export function ProfileForm({
  profile,
  countries,
  timeZones,
}: {
  profile: ProfileValues;
  countries: { value: string; label: string }[];
  timeZones: string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateProfileAction, {});
  const v = state.values ?? profile;
  const err = state.fieldErrors ?? {};

  return (
    // key: after an error, remount so the fields show what was submitted.
    <form
      key={JSON.stringify(state.values ?? profile)}
      action={action}
      className="flex max-w-2xl flex-col gap-5"
    >
      <FormBanner state={state} savedText="Organisation profile saved." />
      <TextField
        label="Name"
        name="name"
        required
        maxLength={120}
        defaultValue={v.name}
        error={err.name}
        hint="Shown across Nexora."
      />
      <TextField
        label="Legal name"
        name="legalName"
        maxLength={200}
        defaultValue={v.legalName}
        error={err.legalName}
        hint="As registered, for contracts and reports."
      />
      <TextField
        label="Industry"
        name="industry"
        maxLength={120}
        defaultValue={v.industry}
        error={err.industry}
      />
      <SelectField
        label="Country"
        name="country"
        options={countries}
        emptyLabel="Not set"
        defaultValue={v.country}
        error={err.country}
      />
      <SelectField
        label="Time zone"
        name="timezone"
        options={timeZones.map((z) => ({ value: z, label: z.replaceAll("_", " ") }))}
        defaultValue={v.timezone}
        error={err.timezone}
        hint="Used for dates in reports and notifications."
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  );
}
