import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, formatDateTime, formatDay } from "@/components/page-shell";
import { Detail, DetailGrid, LOADING } from "@/components/record-view";
import { TabLinks } from "@/components/tab-links";
import { Alert } from "@/components/ui";
import { REVIEW_VIEWS, getReview, type ReviewView } from "@/modules/access-reviews/queries";
import { isOverdue } from "@/modules/access-reviews/rules";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";

import { CancelForm, CloseForm, DecisionTable } from "../review-forms";
import { REVIEWER_LABELS, ReviewBadge } from "../review-ui";

export const metadata: Metadata = { title: "Access review" };

const DONE: Record<string, string> = {
  started: "Review started. The people who confirm have been notified.",
  saved: "Your decisions were saved.",
  closed: "Review closed.",
  cancelled: "Review cancelled.",
};

const Query = z.object({
  view: z.enum(REVIEW_VIEWS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  done: z.string().optional().catch(undefined),
});

export default function ReviewPage(props: PageProps<"/app/requests/reviews/[id]">) {
  return (
    <Suspense fallback={LOADING}>
      <Review {...props} />
    </Suspense>
  );
}

async function Review({ params, searchParams }: PageProps<"/app/requests/reviews/[id]">) {
  const user = await requirePageAccess("/app/requests/reviews/[id]");
  if (!hasFeature(user, "access_requests.reviews")) notFound();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const query = Query.parse(await searchParams);
  const load = (view: ReviewView) =>
    getReview(user.tenant.id, { id, userId: user.userId, view, page: query.page });
  const view = query.view ?? "todo";
  const r = await load(view);
  if (!r) notFound();

  const open = r.status === "OPEN";
  // A finished review has nothing left to do, so it always shows everything.
  const shown = !open && view !== "all" ? ((await load("all")) ?? r) : r;
  const active: ReviewView = open ? view : "all";
  const href = (v: ReviewView, page?: number) =>
    `/app/requests/reviews/${id}?view=${v}${page ? `&page=${page}` : ""}`;
  const labels: Record<ReviewView, string> = {
    todo: `For you to confirm (${r.groups.todo})`,
    others: `Waiting for others (${r.groups.others})`,
    all: `All (${r.groups.all})`,
  };
  const done = query.done ? DONE[query.done] : undefined;

  return (
    <PageShell
      title={r.name}
      back={{ href: "/app/requests/reviews", label: "Access reviews" }}
      actions={<ReviewBadge status={r.status} overdue={isOverdue(r, new Date())} />}
    >
      {done ? <Alert tone="info">{done}</Alert> : null}
      <DetailGrid>
        <Detail label="Which access">{r.application ?? "All applications"}</Detail>
        <Detail label="Who confirms">{REVIEWER_LABELS[r.reviewer]}</Detail>
        <Detail label="Started">
          {formatDateTime(r.started.at)} by {r.started.by ?? "a former user"}
        </Detail>
        <Detail label="Due">{formatDay(r.dueDate)}</Detail>
        <Detail label={!r.administrator ? "Your part" : open ? "Result so far" : "Result"}>
          {[
            `${r.counts.kept} kept`,
            `${r.counts.toRemove} to remove`,
            ...(r.counts.gone > 0 ? [`${r.counts.gone} already removed`] : []),
            `${r.counts.undecided} undecided`,
          ].join(", ")}
        </Detail>
        {r.closed ? (
          <Detail label={r.status === "CLOSED" ? "Closed" : "Cancelled"}>
            {formatDateTime(r.closed.at)} by {r.closed.by ?? "a former user"}
            {r.closed.reason ? `: “${r.closed.reason}”` : ""}
          </Detail>
        ) : (
          <Detail label="Repeat">
            {r.repeatMonths ? `Every ${r.repeatMonths} months` : "Only once"}
          </Detail>
        )}
        {r.waiting.length > 0 ? (
          <Detail label="Still to decide">
            {r.waiting.map((w) => `${w.who} (${w.count})`).join(", ")}
          </Detail>
        ) : null}
      </DetailGrid>

      {open ? (
        <TabLinks
          label="Access in this review"
          tabs={REVIEW_VIEWS.filter((v) => v !== "others" || r.administrator).map((v) => ({
            href: href(v),
            label: labels[v],
          }))}
          active={href(active)}
        />
      ) : null}
      {active === "others" && shown.items.length > 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          As an access administrator you can step in for someone, with a comment. This is recorded.
        </p>
      ) : null}
      {shown.items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
          {active === "todo" ? "Nothing is left for you to confirm." : "Nothing is waiting."}
        </p>
      ) : (
        <DecisionTable
          reviewId={r.id}
          view={active}
          administrator={r.administrator}
          items={shown.items.map((i) => ({
            ...i,
            sinceText: i.since ? `Since ${formatDay(i.since)}` : "Start unknown",
            decidedText:
              i.at && i.by
                ? `${i.by}${i.byAdministrator ? " (access administrator)" : ""}, ${formatDateTime(i.at)}`
                : null,
          }))}
        />
      )}
      {shown.pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {shown.page > 1 ? (
            <Link href={href(active, shown.page - 1)} className="text-link hover:underline">
              ← Previous
            </Link>
          ) : null}
          <span className="text-zinc-500">
            Page {shown.page} of {shown.pages}. Save before you change the page.
          </span>
          {shown.page < shown.pages ? (
            <Link href={href(active, shown.page + 1)} className="text-link hover:underline">
              Next →
            </Link>
          ) : null}
        </nav>
      ) : null}

      {open && r.administrator ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="bg-surface flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
            <h2 className="text-sm font-semibold">Close the review</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Decisions become final. Access that nobody confirmed is to be removed.
            </p>
            <CloseForm reviewId={r.id} undecided={r.counts.undecided} />
          </section>
          <section className="bg-surface flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
            <h2 className="text-sm font-semibold">Cancel the review</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              For a review started by mistake. Decisions already made stay; undecided access is
              kept.
            </p>
            <CancelForm reviewId={r.id} />
          </section>
        </div>
      ) : null}
    </PageShell>
  );
}
