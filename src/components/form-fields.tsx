import { useId, type ReactNode } from "react";

/** Labelled inputs with an error or hint line, for forms in the signed-in area. */

const control =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 aria-invalid:border-red-500 disabled:opacity-70 dark:border-zinc-700 dark:bg-zinc-950";

function Wrapper({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      {children}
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

export function TextField({
  label,
  name,
  defaultValue,
  error,
  hint,
  required = false,
  maxLength,
  disabled,
  type = "text",
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  error?: string;
  hint?: string;
  required?: boolean;
  maxLength?: number;
  disabled?: boolean;
  type?: "text" | "email" | "date" | "url";
}) {
  // Not from the name: a page can have two forms with the same field.
  const id = useId();
  return (
    <Wrapper id={id} label={required ? label : `${label} (optional)`} error={error} hint={hint}>
      <input
        id={id}
        name={name}
        type={type}
        required={required}
        maxLength={maxLength}
        disabled={disabled}
        defaultValue={defaultValue ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note`}
        className={control}
      />
    </Wrapper>
  );
}

export function SelectField({
  label,
  name,
  options,
  defaultValue,
  emptyLabel,
  error,
  hint,
  disabled,
}: {
  label: string;
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string | null;
  /** When given, an empty first option with this text (the field is optional). */
  emptyLabel?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
}) {
  // Not from the name: a page can have two forms with the same field.
  const id = useId();
  return (
    <Wrapper id={id} label={label} error={error} hint={hint}>
      <select
        id={id}
        name={name}
        disabled={disabled}
        defaultValue={defaultValue ?? ""}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note`}
        className={control}
      >
        {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Wrapper>
  );
}
