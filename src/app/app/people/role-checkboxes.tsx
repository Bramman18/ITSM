export interface RoleOption {
  key: string;
  name: string;
  description: string | null;
}

/** Role picker used by the invite form and the member page. */
export function RoleCheckboxes({
  roles,
  selected,
  disabled,
}: {
  roles: RoleOption[];
  selected: string[];
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {roles.map((r) => (
        <label
          key={r.key}
          className="flex cursor-pointer gap-3 rounded-md border border-zinc-200 p-3 text-sm has-checked:border-blue-600 has-checked:bg-blue-50/50 has-disabled:cursor-default dark:border-zinc-800 dark:has-checked:bg-blue-950/40"
        >
          <input
            type="checkbox"
            name="roles"
            value={r.key}
            defaultChecked={selected.includes(r.key)}
            disabled={disabled}
            className="mt-0.5"
          />
          <span>
            <span className="font-medium">{r.name}</span>
            {r.description ? (
              <span className="block text-xs text-zinc-500">{r.description}</span>
            ) : null}
          </span>
        </label>
      ))}
    </div>
  );
}
