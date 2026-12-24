"use client";

import { useActionState, useState } from "react";
import { Alert, Button } from "@/components/ui";
import {
  FEATURES,
  effectiveSwitches,
  switchName,
  type SwitchKey,
} from "@/modules/platform/features/catalogue";
import { setFeaturesAction, type FeaturesState } from "../actions";

/**
 * Switches for a tenant's features and the options inside them (US-122, US-123).
 * An option is greyed out until everything it needs is on; the server checks again.
 */
export function FeaturesForm({ tenantId, enabled }: { tenantId: string; enabled: SwitchKey[] }) {
  const [state, action, pending] = useActionState<FeaturesState, FormData>(setFeaturesAction, {});
  const [on, setOn] = useState<ReadonlySet<SwitchKey>>(new Set(enabled));

  const toggle = (key: SwitchKey) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  // Includes options that go off because their feature does.
  const kept = effectiveSwitches(on);
  const removed = enabled.filter((key) => !kept.has(key));

  return (
    <form
      action={action}
      onSubmit={(e) => {
        const names = removed.map(switchName).join(", ");
        if (removed.length > 0 && !window.confirm(`Switch off for this customer: ${names}?`))
          e.preventDefault();
      }}
      className="flex flex-col gap-4 text-sm"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="tenantId" value={tenantId} />
      <ul className="flex flex-col gap-4">
        {FEATURES.map((f) => (
          <li key={f.key} className="flex flex-col gap-2">
            <SwitchRow
              switchKey={f.key}
              name={f.name}
              description={f.description}
              checked={on.has(f.key)}
              onChange={() => toggle(f.key)}
            />
            <ul className="ml-7 flex flex-col gap-2 border-l border-zinc-200 pl-4 dark:border-zinc-800">
              {f.options.map((o) => {
                const needs = [f.key, o.requires].find((k) => k && !on.has(k));
                return (
                  <li key={o.key}>
                    <SwitchRow
                      switchKey={o.key}
                      name={o.name}
                      description={o.description}
                      checked={!needs && on.has(o.key)}
                      onChange={() => toggle(o.key)}
                      needs={needs ? switchName(needs) : undefined}
                    />
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save features"}
        </Button>
      </div>
    </form>
  );
}

function SwitchRow({
  switchKey,
  name,
  description,
  checked,
  onChange,
  needs,
}: {
  switchKey: SwitchKey;
  name: string;
  description: string;
  checked: boolean;
  onChange: () => void;
  /** The feature that must be on first. */
  needs?: string;
}) {
  return (
    <label className={`flex items-start gap-3 ${needs ? "opacity-60" : ""}`}>
      <input
        type="checkbox"
        name="feature"
        value={switchKey}
        checked={checked}
        disabled={Boolean(needs)}
        onChange={onChange}
        className="mt-1"
      />
      <span className="flex flex-col">
        <span className="font-medium">{name}</span>
        <span className="text-xs text-zinc-500">
          {description}
          {needs ? ` Needs ${needs}.` : ""}
        </span>
      </span>
    </label>
  );
}
