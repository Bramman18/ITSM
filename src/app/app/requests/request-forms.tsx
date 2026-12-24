"use client";

import { useActionState } from "react";
import { SelectField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import { REASON_MIN, TEXT_MAX, type ApprovalKind } from "@/modules/access-requests/rules";
import {
  cancelRequestAction,
  decideRequestAction,
  provideAccessAction,
  removeAccessAction,
  submitRequestAction,
  type RequestFormState,
} from "./actions";

function TextArea({
  label,
  required = false,
  minLength,
  defaultValue,
}: {
  label: string;
  required?: boolean;
  minLength?: number;
  defaultValue?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <textarea
        name="text"
        required={required}
        minLength={minLength}
        maxLength={TEXT_MAX}
        rows={3}
        defaultValue={defaultValue}
        className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700"
      />
    </label>
  );
}

/** Ask for an application (US-211). */
export function SubmitForm({
  applications,
  selected,
}: {
  applications: { value: string; label: string }[];
  selected?: string;
}) {
  const [state, action, pending] = useActionState<RequestFormState, FormData>(
    submitRequestAction,
    {},
  );
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex max-w-xl flex-col gap-5"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <SelectField
        label="Application"
        name="applicationId"
        options={applications}
        emptyLabel="— Choose —"
        defaultValue={state.values?.applicationId ?? selected}
      />
      <TextArea
        label="Why do you need it?"
        required
        minLength={REASON_MIN}
        defaultValue={state.values?.text}
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send request"}
        </Button>
      </div>
    </form>
  );
}

/** Approve or reject the current step (US-212). `kind` is the step the person sees. */
export function DecisionForm({
  requestId,
  kind,
  stepIn,
  canApprove,
}: {
  requestId: string;
  kind: ApprovalKind;
  /** Deciding for somebody else: a comment is always needed. */
  stepIn: boolean;
  canApprove: boolean;
}) {
  const [state, action, pending] = useActionState<RequestFormState, FormData>(
    decideRequestAction,
    {},
  );
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex flex-col gap-3"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="kind" value={kind} />
      <TextArea
        label={stepIn ? "Comment (required)" : "Comment (required to reject)"}
        required={stepIn}
        defaultValue={state.values?.text}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          name="decision"
          value="approve"
          disabled={pending || !canApprove}
          className="bg-green-700 hover:bg-green-800"
        >
          Approve
        </Button>
        <Button
          type="submit"
          name="decision"
          value="reject"
          disabled={pending}
          className="bg-red-600 hover:bg-red-700"
        >
          Reject
        </Button>
      </div>
    </form>
  );
}

const STEPS = {
  provide: { action: provideAccessAction, button: "Access given", style: "" },
  remove: {
    action: removeAccessAction,
    button: "Access removed",
    style: "bg-red-600 hover:bg-red-700",
  },
  cancel: {
    action: cancelRequestAction,
    button: "Cancel request",
    style: "bg-zinc-600 hover:bg-zinc-700",
  },
};

/** Record that access was given or removed, or cancel the request. */
export function NoteForm({
  requestId,
  step,
  label,
  required = false,
  suggestion,
}: {
  requestId: string;
  step: keyof typeof STEPS;
  label: string;
  required?: boolean;
  /** Text to start with, which the person can change. */
  suggestion?: string;
}) {
  const { action: run, button, style } = STEPS[step];
  const [state, action, pending] = useActionState<RequestFormState, FormData>(run, {});
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex flex-col gap-3"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="requestId" value={requestId} />
      <TextArea label={label} required={required} defaultValue={state.values?.text ?? suggestion} />
      <div>
        <Button type="submit" disabled={pending} className={style}>
          {button}
        </Button>
      </div>
    </form>
  );
}
