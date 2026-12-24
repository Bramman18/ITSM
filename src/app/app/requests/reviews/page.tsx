import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageShell, formatDay, primaryLinkClass } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { listReviews } from "@/modules/access-reviews/queries";
import { isOverdue, toDay } from "@/modules/access-reviews/rules";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { RequestTabs } from "../request-ui";
import { ReviewBadge } from "./review-ui";

export const metadata: Metadata = { title: "Access reviews" };

export default function ReviewsPage() {
  return (
    <Suspense fallback={LOADING}>
      <Reviews />
    </Suspense>
  );
}

async function Reviews() {
  const user = await requirePageAccess("/app/requests/reviews");
  if (!hasFeature(user, "access_requests.reviews")) notFound();
  const { administrator, reviews, next } = await listReviews(user.tenant.id, user.userId);
  const now = new Date();
  return (
    <PageShell
      title="Access requests"
      actions={
        administrator ? (
          <Link href="/app/requests/reviews/new" className={primaryLinkClass}>
            Start a review
          </Link>
        ) : undefined
      }
    >
      <RequestTabs user={user} active="/app/requests/reviews" />
      {next.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
          <h2 className="font-semibold">Next reviews</h2>
          <ul className="flex flex-col gap-1">
            {next.map((n) => (
              <li key={n.from}>
                {n.name}:{" "}
                {toDay(n.due) <= toDay(now) ? (
                  <strong className="text-red-700 dark:text-red-300">
                    due since {formatDay(n.due)}
                  </strong>
                ) : (
                  `due on ${formatDay(n.due)}`
                )}{" "}
                ·{" "}
                <Link
                  href={`/app/requests/reviews/new?from=${n.from}`}
                  className="text-blue-600 hover:underline"
                >
                  Start it
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {reviews.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
          {administrator
            ? "No reviews yet. Start one to ask managers or owners who still needs their access."
            : "There is no access for you to confirm."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">Review</th>
                <th className="px-4 py-3 font-medium">Due</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Decided</th>
                <th className="px-4 py-3 font-medium">For you to confirm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {reviews.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`/app/requests/reviews/${r.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {r.name}
                    </Link>
                    <div className="text-xs text-zinc-500">
                      {r.application ?? "All applications"}
                    </div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDay(r.dueDate)}</td>
                  <td className="px-4 py-3">
                    <ReviewBadge status={r.status} overdue={isOverdue(r, now)} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {r.counts.total - r.counts.undecided} of {r.counts.total}
                  </td>
                  <td className="px-4 py-3">{r.forMe > 0 ? <strong>{r.forMe}</strong> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageShell>
  );
}
