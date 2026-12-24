"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SelectField, TextField } from "@/components/form-fields";
import { Alert, Button } from "@/components/ui";
import { TEXT_MAX, type ApprovalKind } from "@/modules/access-requests/rules";
import type { ReviewItemView } from "@/modules/access-reviews/queries";
import { REPEAT_MONTHS, REVIEW_NAME_MAX } from "@/modules/access-reviews/rules";
import {
  cancelReviewAction,
  closeReviewAction,
  decideReviewAction,
  startReviewAction,
  type ReviewFormState,
} from "./actions";
import { DecisionBadge, REVIEWER_LABELS } from "./review-ui";

/** Start a review (US-214). */
export function StartForm({
  kinds,
  applications,
  defaults,
}: {
  kinds: ApprovalKind[];
  applications: { value: string; label: string }[];
  defaults: Record<string, string>;
}) {
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(startReviewAction, {});
  const v = state.values ?? defaults;
  return (
    <form
      key={JSON.stringify(state.values ?? null)}
      action={action}
      className="flex max-w-xl flex-col gap-5"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <TextField
        label="Name"
        name="name"
        required
        maxLength={REVIEW_NAME_MAX}
        defaultValue={v.name}
      />
      <SelectField
        label="Which access"
        name="applicationId"
        options={applications}
        emptyLabel="All applications"
        defaultValue={v.applicationId}
      />
      <SelectField
        label="Who confirms"
        name="reviewer"
        options={kinds.map((k) => ({ value: k, label: REVIEWER_LABELS[k] }))}
        defaultValue={v.reviewer}
        hint="Access nobody else can confirm goes to the access administrators."
      />
      <TextField label="Due date" name="dueDate" type="date" required defaultValue={v.dueDate} />
      <SelectField
        label="Repeat"
        name="repeatMonths"
        options={REPEAT_MONTHS.map((m) => ({ value: String(m), label: `Every ${m} months` }))}
        emptyLabel="Only once"
        defaultValue={v.repeatMonths}
        hint="The reviews page shows when the next one is due. You start it yourself."
      />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Starting…" : "Start review"}
        </Button>
      </div>
    </form>
  );
}

const CHOICES = [
  { value: "KEEP", label: "Keep" },
  { value: "REMOVE", label: "Remove" },
] as const;

/** Keep or remove, for a page of employees at once (US-215). */
export function DecisionTable({
  reviewId,
  view,
  items,
  administrator,
}: {
  reviewId: string;
  view: string;
  items: (ReviewItemView & { sinceText: string; decidedText: string | null })[];
  /** Administrators also see who is asked, and can open the request. */
  administrator: boolean;
}) {
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(
    decideReviewAction,
    {},
  );
  const values = state.values;
  const editable = items.some((i) => i.can);
  return (
    <form
      key={JSON.stringify(values ?? items.map((i) => [i.id, i.decision]))}
      action={action}
      className="flex flex-col gap-4"
    >
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="reviewId" value={reviewId} />
      <input type="hidden" name="view" value={view} />
      <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-3 font-medium">Employee</th>
              <th className="px-4 py-3 font-medium">Access</th>
              <th className="px-4 py-3 font-medium">Still needed?</th>
              <th className="px-4 py-3 font-medium">Comment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {items.map((i) => {
              const who = `${i.employee}, ${i.application}`;
              const chosen =
                values?.[`decision:${i.id}`] ?? (i.decision === "PENDING" ? "" : i.decision);
              return (
                <tr key={i.id} className="align-top">
                  <td className="px-4 py-3">
                    <span className="font-medium">{i.employee}</span>
                    {i.jobTitle ? <div className="text-xs text-zinc-500">{i.jobTitle}</div> : null}
                    {i.unusable ? (
                      <div className="text-xs text-red-700 dark:text-red-300">{i.unusable}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {i.application}
                    <div className="max-w-xs text-xs text-zinc-500">
                      Since {i.sinceText}: “{i.reason}”
                    </div>
                    {administrator && i.decision === "PENDING" ? (
                      <div className="text-xs text-zinc-500">
                        Waiting for {i.reviewers.join(" or ") || "an access administrator"}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {i.can ? (
                      <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
                        <legend className="sr-only">{who}</legend>
                        <input type="hidden" name={`seen:${i.id}`} value={i.decision} />
                        {CHOICES.map((c) => (
                          <label key={c.value} className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              name={`decision:${i.id}`}
                              value={c.value}
                              defaultChecked={chosen === c.value}
                              disabled={c.value === "KEEP" && i.unusable !== null}
                            />
                            {c.label}
                          </label>
                        ))}
                      </fieldset>
                    ) : (
                      <DecisionBadge decision={i.decision} />
                    )}
                    {i.own && i.decision === "PENDING" ? (
                      <div className="text-xs text-zinc-500">
                        Your own access: someone else confirms it.
                      </div>
                    ) : null}
                    {i.decidedText ? (
                      <div className="mt-1 text-xs text-zinc-500">{i.decidedText}</div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {i.can ? (
                      <input
                        name={`comment:${i.id}`}
                        aria-label={`Comment for ${who}`}
                        maxLength={TEXT_MAX}
                        placeholder={i.stepIn ? "Required: you are stepping in" : "Optional"}
                        defaultValue={values?.[`comment:${i.id}`] ?? i.comment ?? ""}
                        className="w-full min-w-40 rounded-md border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
                      />
                    ) : (
                      i.comment
                    )}
                    {administrator ? (
                      <Link
                        href={`/app/requests/${i.requestId}`}
                        aria-label={`Request of ${who}`}
                        className="text-xs text-blue-600 hover:underline"
                      >
                        Request
                      </Link>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editable ? (
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save decisions"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/** Close the review; undecided access is then to be removed (US-216). */
export function CloseForm({ reviewId, undecided }: { reviewId: string; undecided: number }) {
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(closeReviewAction, {});
  return (
    <form action={action} className="flex flex-col gap-3 text-sm">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="reviewId" value={reviewId} />
      {undecided > 0 ? (
        <label className="flex items-center gap-2">
          <input type="checkbox" name="confirm" value="yes" required />
          Put the undecided access ({undecided}) on the “To remove” list
        </label>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          Close review
        </Button>
      </div>
    </form>
  );
}

export function CancelForm({ reviewId }: { reviewId: string }) {
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(
    cancelReviewAction,
    {},
  );
  return (
    <form key={state.values?.reason ?? ""} action={action} className="flex flex-col gap-3 text-sm">
      {state.error ? <Alert>{state.error}</Alert> : null}
      <input type="hidden" name="reviewId" value={reviewId} />
      <label className="flex flex-col gap-1">
        <span className="font-medium">Reason</span>
        <input
          name="reason"
          required
          maxLength={TEXT_MAX}
          defaultValue={state.values?.reason}
          className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700"
        />
      </label>
      <div>
        <Button type="submit" disabled={pending} className="bg-zinc-600 hover:bg-zinc-700">
          Cancel review
        </Button>
      </div>
    </form>
  );
}
