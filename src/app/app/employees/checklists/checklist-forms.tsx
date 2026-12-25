"use client";

import { startTransition, useActionState, useState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import {
  COMMENT_MAX,
  DATE_LABELS,
  KIND_LABELS,
  MAX_DAYS,
  MAX_TASKS,
  TEAMS,
  TEAM_LABELS,
  type ChecklistKind,
  type TaskState,
  type Team,
  type TemplateTask,
} from "@/modules/checklists/rules";
import {
  cancelChecklistAction,
  saveTemplateAction,
  setTaskAction,
  startChecklistAction,
  type ChecklistFormState,
} from "./actions";

const control =
  "rounded-md border border-zinc-300 bg-transparent px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950";
const quiet =
  "rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:border-blue-600 disabled:opacity-60 dark:border-zinc-700";

/** Start a checklist for one employee. `kinds` are those they can have now. */
export function StartForm({ employeeId, kinds }: { employeeId: string; kinds: ChecklistKind[] }) {
  const [state, action, pending] = useActionState<ChecklistFormState, FormData>(
    startChecklistAction,
    {},
  );
  if (kinds.length === 0) return null;
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex flex-col gap-3"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="employeeId" value={employeeId} />
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          label="Start a checklist"
          name="kind"
          options={kinds.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          defaultValue={state.values?.kind}
          emptyLabel="Choose…"
        />
        <TextField
          label="Date"
          name="date"
          type="date"
          required
          defaultValue={state.values?.date}
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Starting…" : "Start"}
        </Button>
      </div>
      <p className="text-xs text-zinc-500">
        The date is the {kinds.map((k) => DATE_LABELS[k].toLowerCase()).join(", or the ")}. The
        people who have tasks are notified.
      </p>
    </form>
  );
}

/** Buttons for one task. "Not needed" asks for the reason first. */
export function TaskForm({
  taskId,
  seen,
  title,
}: {
  taskId: string;
  seen: TaskState;
  title: string;
}) {
  const [state, action, pending] = useActionState<ChecklistFormState, FormData>(setTaskAction, {});
  const [asking, setAsking] = useState(false);
  return (
    <form action={action} className="flex flex-col items-end gap-2">
      <input type="hidden" name="taskId" value={taskId} />
      <input type="hidden" name="seen" value={seen} />
      {seen !== "OPEN" ? (
        <button
          name="state"
          value="OPEN"
          disabled={pending}
          className={quiet}
          aria-label={`Open again: ${title}`}
        >
          Open again
        </button>
      ) : asking ? (
        <div className="flex flex-wrap justify-end gap-2">
          <input
            name="comment"
            required
            autoFocus
            maxLength={COMMENT_MAX}
            defaultValue={state.values?.comment}
            placeholder="Why is it not needed?"
            aria-label={`Why is it not needed: ${title}`}
            className={control}
          />
          <button name="state" value="NOT_NEEDED" disabled={pending} className={quiet}>
            Save
          </button>
          <button type="button" onClick={() => setAsking(false)} className={quiet}>
            Back
          </button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            name="state"
            value="DONE"
            disabled={pending}
            className="px-3 py-1.5"
            aria-label={`Done: ${title}`}
          >
            {pending ? "Saving…" : "Done"}
          </Button>
          <button
            type="button"
            onClick={() => setAsking(true)}
            className={quiet}
            aria-label={`Not needed: ${title}`}
          >
            Not needed
          </button>
        </div>
      )}
      {state.error ? <Alert>{state.error}</Alert> : null}
    </form>
  );
}

export function CancelForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState<ChecklistFormState, FormData>(
    cancelChecklistAction,
    {},
  );
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex max-w-xl flex-col gap-3"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Reason</span>
        <input
          name="reason"
          required
          maxLength={COMMENT_MAX}
          defaultValue={state.values?.reason}
          className={control}
        />
      </label>
      <div>
        <button type="submit" disabled={pending} className={quiet}>
          {pending ? "Cancelling…" : "Cancel the checklist"}
        </button>
      </div>
    </form>
  );
}

type Row = { key: number; title: string; details: string; team: Team; days: string };

/** The organisation's own tasks for one kind of checklist. */
export function TemplateForm({
  kind,
  tasks,
  own,
}: {
  kind: ChecklistKind;
  tasks: TemplateTask[];
  own: boolean;
}) {
  const [state, dispatch, pending] = useActionState<ChecklistFormState, FormData>(
    saveTemplateAction,
    {},
  );
  const [rows, setRows] = useState<Row[]>(() =>
    tasks.map((t, key) => ({ ...t, key, details: t.details ?? "", days: String(t.days) })),
  );
  const [nextKey, setNextKey] = useState(tasks.length);
  const set = (key: number, change: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));

  function send(reset: boolean) {
    const data = new FormData();
    data.set("kind", kind);
    if (reset) data.set("reset", "yes");
    data.set(
      "tasks",
      JSON.stringify(
        rows.map((r) => ({
          title: r.title,
          details: r.details,
          team: r.team,
          // An empty box is not 0; the server refuses it.
          days: r.days.trim() === "" ? null : Number(r.days),
        })),
      ),
    );
    startTransition(() => dispatch(data));
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(false);
      }}
      className="flex flex-col gap-4 text-sm"
    >
      <ol className="flex flex-col gap-3">
        {rows.map((r, i) => (
          <li
            key={r.key}
            className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-6 text-zinc-500">{i + 1}.</span>
              <input
                aria-label={`Task ${i + 1}: what to do`}
                value={r.title}
                onChange={(e) => set(r.key, { title: e.target.value })}
                required
                maxLength={120}
                placeholder="What to do"
                className={`${control} min-w-48 flex-1`}
              />
              <button
                type="button"
                onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
                className={quiet}
                aria-label={`Remove task ${i + 1}`}
              >
                Remove
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:pl-8">
              <select
                aria-label={`Task ${i + 1}: who does it`}
                value={r.team}
                onChange={(e) => set(r.key, { team: e.target.value as Team })}
                className={control}
              >
                {TEAMS.map((t) => (
                  <option key={t} value={t}>
                    {TEAM_LABELS[t]}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2">
                <input
                  type="number"
                  value={r.days}
                  onChange={(e) => set(r.key, { days: e.target.value })}
                  required
                  min={-MAX_DAYS}
                  max={MAX_DAYS}
                  className={`${control} w-20`}
                  aria-label={`Task ${i + 1}: days after the date, negative for before`}
                />
                days after
              </label>
              <input
                aria-label={`Task ${i + 1}: details`}
                value={r.details}
                onChange={(e) => set(r.key, { details: e.target.value })}
                maxLength={300}
                placeholder="Details (optional)"
                className={`${control} min-w-48 flex-1`}
              />
            </div>
          </li>
        ))}
      </ol>
      {state.error && !pending ? <Alert>{state.error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save tasks"}
        </Button>
        <button
          type="button"
          disabled={rows.length >= MAX_TASKS}
          onClick={() => {
            setRows((all) => [
              ...all,
              { key: nextKey, title: "", details: "", team: "HR", days: "0" },
            ]);
            setNextKey(nextKey + 1);
          }}
          className={quiet}
        >
          Add a task
        </button>
        {own ? (
          <button type="button" disabled={pending} onClick={() => send(true)} className={quiet}>
            Go back to the ready-made tasks
          </button>
        ) : null}
      </div>
    </form>
  );
}
