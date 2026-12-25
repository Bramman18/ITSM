import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { z } from "zod";
import { PageShell, formatDateTime, formatDay } from "@/components/page-shell";
import { Detail, DetailGrid, LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { getRequest, type RequestDetail } from "@/modules/access-requests/queries";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { DecisionForm, NoteForm } from "../request-forms";
import { AccessBadge, ApprovalBadge, KIND_LABELS } from "../request-ui";

export const metadata: Metadata = { title: "Access request" };

const DONE: Record<string, string> = {
  sent: "Request sent. You will be notified when it is decided.",
  cancelled: "Request cancelled.",
  decided: "Your decision was saved.",
  provided: "Recorded: access was given.",
  removed: "Recorded: access was removed.",
};

export default function RequestPage(props: PageProps<"/app/requests/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Request {...props} />
    </Suspense>
  );
}

async function Request({ params, searchParams }: PageProps<"/app/requests/[id]">) {
  const user = await requirePageAccess("/app/requests/[id]");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [r, query] = await Promise.all([
    getRequest(user.tenant.id, {
      id,
      userId: user.userId,
      canProvide: hasPermissions(user, "access_request:provision"),
    }),
    searchParams,
  ]);
  if (!r) notFound();
  const done = typeof query.done === "string" ? DONE[query.done] : undefined;

  return (
    <PageShell
      title={`${r.application.name} for ${r.employee.name}`}
      back={{ href: "/app/requests", label: "My requests" }}
    >
      {done ? <Alert tone="info">{done}</Alert> : null}
      {!r.usable && (r.status === "PENDING" || r.provisioning === "TO_DO") ? (
        <Alert>
          The application was retired or the employee has left, so this request can only be rejected
          or cancelled.
        </Alert>
      ) : null}

      <DetailGrid>
        <Detail label="Employee">
          {r.employee.name}
          {r.jobTitle ? `, ${r.jobTitle}` : ""}
        </Detail>
        <Detail label={r.preexisting ? "Recorded" : "Requested"}>
          {formatDateTime(r.createdAt)}
        </Detail>
        <Detail label="Approval">
          <ApprovalBadge
            status={r.status}
            currentKind={r.currentKind}
            preexisting={r.preexisting}
          />
        </Detail>
        <Detail label="Access">
          <AccessBadge provisioning={r.provisioning} toRemove={r.removalReason !== null} />
        </Detail>
        <Detail label="Reason">
          <span className="whitespace-pre-line">{r.reason}</span>
        </Detail>
        {r.removalReason ? <Detail label="To be removed because">{r.removalReason}</Detail> : null}
        {r.status === "CANCELLED" ? (
          <Detail label="Cancelled because">{r.closedReason}</Detail>
        ) : null}
      </DetailGrid>

      <Progress r={r} />

      {r.can.decide && r.currentKind ? (
        <Panel
          title={`Your decision${r.can.stepIn ? ` for ${r.waitingFor.join(" or ") || "the " + KIND_LABELS[r.currentKind].toLowerCase()}` : ""}`}
          note={
            r.can.stepIn
              ? r.waitingFor.length > 0
                ? "You are stepping in as an access administrator. This is recorded."
                : "Nobody else can decide this step at the moment, so it is for an access administrator."
              : undefined
          }
        >
          <DecisionForm
            requestId={r.id}
            kind={r.currentKind}
            stepIn={r.can.stepIn}
            canApprove={r.usable}
          />
        </Panel>
      ) : null}
      {r.can.provide ? (
        <Panel
          title="Give access"
          note={`Set up ${r.application.name} for ${r.employee.name}, then record it here.`}
        >
          <NoteForm requestId={r.id} step="provide" label="Note for the employee (optional)" />
        </Panel>
      ) : null}
      {r.can.remove ? (
        <Panel
          title="Remove access"
          note={`Take the access away in ${r.application.name}, then record it here.`}
        >
          <NoteForm
            requestId={r.id}
            step="remove"
            label="Reason"
            required
            suggestion={r.removalReason ?? undefined}
          />
        </Panel>
      ) : null}
      {r.can.cancel ? (
        <Panel title="Cancel">
          <NoteForm
            requestId={r.id}
            step="cancel"
            label={r.own ? "Reason (optional)" : "Reason"}
            required={!r.own}
          />
        </Panel>
      ) : null}
    </PageShell>
  );
}

function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="bg-surface flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
      <h2 className="text-sm font-semibold">{title}</h2>
      {note ? <p className="text-sm text-zinc-600 dark:text-zinc-400">{note}</p> : null}
      {children}
    </section>
  );
}

/** Every step so far and what comes next, oldest first. */
function Progress({ r }: { r: RequestDetail }) {
  const entries: { key: string; text: string; note?: string | null }[] = r.steps.map((s) => {
    const who = KIND_LABELS[s.kind];
    if (s.status === "PENDING") {
      const text =
        r.status !== "PENDING"
          ? "not needed any more"
          : s.kind !== r.currentKind
            ? "comes next"
            : `waiting for ${r.waitingFor.join(" or ") || "an access administrator"}`;
      return { key: s.kind, text: `${who}: ${text}` };
    }
    const by = `${s.by ?? "a former user"}${s.byAdministrator ? " (stepped in as access administrator)" : ""}`;
    return {
      key: s.kind,
      text: `${who}: ${s.status === "APPROVED" ? "approved" : "rejected"} by ${by}, ${formatDateTime(s.at!)}`,
      note: s.comment,
    };
  });
  if (r.recordedBy)
    entries.push({
      key: "recorded",
      text: `Existing access${r.since ? ` since ${formatDay(r.since)}` : ""}, recorded by ${r.recordedBy}, ${formatDateTime(r.createdAt)}`,
    });
  if (r.provided)
    entries.push({
      key: "provided",
      text: `Access given by ${r.provided.by ?? "a former user"}, ${formatDateTime(r.provided.at)}`,
      note: r.provided.note,
    });
  for (const v of r.reviews) {
    const what =
      v.decision === "NOT_CONFIRMED"
        ? "not confirmed by anyone"
        : `${v.decision === "KEEP" ? "still needed" : "not needed any more"}, says ${v.by ?? "a former user"}`;
    entries.push({
      key: v.id,
      text: `Access review “${v.review}”: ${what}, ${formatDateTime(v.at)}`,
      note: v.comment,
    });
  }
  if (r.removed)
    entries.push({
      key: "removed",
      text: `Access removed by ${r.removed.by ?? "a former user"}, ${formatDateTime(r.removed.at)}`,
      note: r.removed.note,
    });
  return (
    <section className="flex flex-col gap-3 text-sm">
      <h2 className="font-semibold">Progress</h2>
      <ol className="flex flex-col gap-2">
        {entries.map((e) => (
          <li key={e.key} className="border-l-2 border-zinc-200 pl-3 dark:border-zinc-800">
            {e.text}
            {e.note ? (
              <p className="whitespace-pre-line text-zinc-600 dark:text-zinc-400">“{e.note}”</p>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
