import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { reviewChoices } from "@/modules/access-reviews/queries";
import { reviewerKinds, toDay } from "@/modules/access-reviews/rules";
import { hasFeature, requirePageAccess } from "@/modules/platform/auth/current";
import { StartForm } from "../review-forms";

export const metadata: Metadata = { title: "Start an access review" };

const DAY = 24 * 60 * 60 * 1000;
const month = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export default function NewReviewPage(props: PageProps<"/app/requests/reviews/new">) {
  return (
    <Suspense fallback={LOADING}>
      <NewReview {...props} />
    </Suspense>
  );
}

async function NewReview({ searchParams }: PageProps<"/app/requests/reviews/new">) {
  const user = await requirePageAccess("/app/requests/reviews/new");
  if (!hasFeature(user, "access_requests.reviews")) notFound();
  const from = z.uuid().safeParse((await searchParams).from);
  const { total, applications, previous } = await reviewChoices(
    user.tenant.id,
    from.success ? from.data : null,
  );
  const kinds = reviewerKinds(user.features);
  const now = new Date();
  return (
    <PageShell
      title="Start an access review"
      back={{ href: "/app/requests/reviews", label: "Access reviews" }}
    >
      {total === 0 ? (
        <Alert tone="info">
          There is nothing to review: no access is recorded as given, or it is all in open reviews
          already.
        </Alert>
      ) : (
        <>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {total} recorded {total === 1 ? "access" : "accesses"} can be reviewed. The people you
            choose are notified and decide for each employee: keep or remove.
          </p>
          <StartForm
            kinds={kinds}
            applications={applications.map((a) => ({ value: a.id, label: a.name }))}
            defaults={{
              name: `Access review ${month.format(now)}`,
              applicationId: previous?.applicationId ?? "",
              reviewer:
                previous && kinds.includes(previous.reviewer) ? previous.reviewer : kinds[0],
              dueDate: toDay(new Date(now.getTime() + 14 * DAY)),
              repeatMonths: String(previous?.repeatMonths ?? ""),
            }}
          />
        </>
      )}
    </PageShell>
  );
}
