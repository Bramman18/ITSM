"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui";
import { suggestSlug } from "@/modules/platform/tenants/slug";
import { createTenantAction, type CreateTenantState } from "../actions";

type FieldName = "name" | "slug" | "organisationName" | "adminName" | "adminEmail";

export function CreateTenantForm() {
  const [state, action, pending] = useActionState<CreateTenantState, FormData>(
    createTenantAction,
    {},
  );
  const v = state.values ?? {};

  // Suggest the short code and organisation name from the tenant name until edited by hand.
  const [name, setName] = useState(v.name ?? "");
  const [slug, setSlug] = useState(v.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(v.slug));
  const [orgName, setOrgName] = useState(v.organisationName ?? "");
  const [orgEdited, setOrgEdited] = useState(Boolean(v.organisationName));

  const err = (f: FieldName) => state.fieldErrors?.[f];

  return (
    <form action={action} className="flex max-w-xl flex-col gap-6">
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-sm font-semibold">Customer</legend>
        <Input
          label="Tenant name"
          name="name"
          required
          value={name}
          error={err("name")}
          onChange={(value) => {
            setName(value);
            if (!slugEdited) setSlug(suggestSlug(value));
            if (!orgEdited) setOrgName(value);
          }}
        />
        <Input
          label="Short code"
          name="slug"
          required
          value={slug}
          error={err("slug")}
          hint="Lowercase letters, numbers and hyphens. Identifies the tenant; cannot be reused."
          onChange={(value) => {
            setSlug(value.toLowerCase());
            setSlugEdited(true);
          }}
        />
        <Input
          label="Organisation (company) name"
          name="organisationName"
          required
          value={orgName}
          error={err("organisationName")}
          hint="The legal entity. A tenant can hold more organisations later."
          onChange={(value) => {
            setOrgName(value);
            setOrgEdited(true);
          }}
        />
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-sm font-semibold">First administrator</legend>
        <Input
          label="Full name"
          name="adminName"
          required
          defaultValue={v.adminName}
          error={err("adminName")}
        />
        <Input
          label="Email"
          name="adminEmail"
          type="email"
          required
          defaultValue={v.adminEmail}
          error={err("adminEmail")}
          hint="They receive an email to set their password, or an access notice if they already use Nexora."
        />
      </fieldset>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create tenant"}
        </Button>
      </div>
    </form>
  );
}

function Input({
  label,
  name,
  hint,
  error,
  onChange,
  value,
  defaultValue,
  type = "text",
  required,
}: {
  label: string;
  name: FieldName;
  hint?: string;
  error?: string;
  onChange?: (value: string) => void;
  value?: string;
  defaultValue?: string;
  type?: string;
  required?: boolean;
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
        required={required}
        {...(onChange ? { value, onChange: (e) => onChange(e.target.value) } : { defaultValue })}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 aria-invalid:border-red-500 dark:border-zinc-700"
      />
      {error ? (
        <span id={`${id}-error`} className="text-xs text-red-600">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="text-xs text-zinc-500">
          {hint}
        </span>
      ) : null}
    </div>
  );
}
