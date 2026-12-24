import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { withTenant, type Tx } from "@/server/db";
import {
  approvalContext,
  isAccessAdministrator,
  ownUserIds,
} from "@/modules/access-requests/people";
import type { ApprovalKind } from "@/modules/access-requests/rules";
import { reviewerFinder } from "./people";
import { nextReviews, type ReviewDecision } from "./rules";
import { reviewable } from "./service";

/**
 * Reading access reviews. Access administrators see everything; others only the access
 * they are asked to confirm or have decided on (US-215 criterion 1).
 */

export const REVIEW_PAGE_SIZE = 50;

const itemContext = {
  id: true,
  decision: true,
  decidedById: true,
  request: { select: approvalContext },
} as const satisfies Prisma.AccessReviewItemSelect;
type ItemContext = Prisma.AccessReviewItemGetPayload<{ select: typeof itemContext }>;

/** What each item is to this person, worked out for a whole review at once. */
async function relation(tx: Tx, tenantId: string, userId: string) {
  const administrator = await isAccessAdministrator(tx, tenantId, userId);
  const reviewersOf = await reviewerFinder(tx, tenantId);
  return {
    administrator,
    of(kind: ApprovalKind, item: ItemContext) {
      const own = ownUserIds(item.request).includes(userId);
      const reviewers = reviewersOf(kind, item.request);
      const forMe = reviewers.includes(userId) || (administrator && !own && reviewers.length === 0);
      return {
        own,
        reviewers,
        /** Mine to confirm; administrators can also step in for the rest. */
        forMe,
        visible: administrator || forMe || item.decidedById === userId,
      };
    },
  };
}

function tally(items: { decision: ReviewDecision }[]) {
  const n = (...ds: ReviewDecision[]) => items.filter((i) => ds.includes(i.decision)).length;
  return {
    total: items.length,
    undecided: n("PENDING"),
    kept: n("KEEP"),
    toRemove: n("REMOVE", "NOT_CONFIRMED"),
    gone: n("GONE"),
  };
}

/** The newest 100 reviews this person has to do with, and for administrators what is next. */
export async function listReviews(tenantId: string, userId: string) {
  return withTenant(tenantId, async (tx) => {
    const rel = await relation(tx, tenantId, userId);
    const rows = await tx.accessReview.findMany({
      where: { tenantId },
      include: { application: { select: { name: true } }, items: { select: itemContext } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    });
    const reviews = rows.flatMap(({ items, application, ...r }) => {
      const mine = items.map((i) => ({ ...i, ...rel.of(r.reviewer, i) })).filter((i) => i.visible);
      if (mine.length === 0) return [];
      return [
        {
          id: r.id,
          name: r.name,
          status: r.status,
          reviewer: r.reviewer,
          application: application?.name ?? null,
          dueDate: r.dueDate,
          counts: tally(mine),
          forMe:
            r.status === "OPEN"
              ? mine.filter((i) => i.forMe && i.decision === "PENDING").length
              : 0,
        },
      ];
    });
    return {
      administrator: rel.administrator,
      reviews,
      next: rel.administrator ? nextReviews(rows) : [],
    };
  });
}

export const REVIEW_VIEWS = ["todo", "others", "all"] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];

/**
 * One review with a page of its access. Null when it does not exist or this person has
 * nothing to do with it.
 */
export async function getReview(
  tenantId: string,
  input: { id: string; userId: string; view: ReviewView; page?: number },
) {
  return withTenant(tenantId, async (tx) => {
    const review = await tx.accessReview.findFirst({
      where: { tenantId, id: input.id },
      include: {
        application: { select: { name: true } },
        startedBy: { select: { displayName: true } },
        closedBy: { select: { displayName: true } },
        items: {
          select: itemContext,
          orderBy: [
            { request: { employee: { lastName: "asc" } } },
            { request: { employee: { firstName: "asc" } } },
            { request: { application: { name: "asc" } } },
            { id: "asc" },
          ],
        },
      },
    });
    if (!review) return null;
    const rel = await relation(tx, tenantId, input.userId);
    const visible = review.items
      .map((i) => ({ ...i, ...rel.of(review.reviewer, i) }))
      .filter((i) => i.visible);
    if (visible.length === 0) return null;

    const open = review.status === "OPEN";
    const groups = {
      todo: open ? visible.filter((i) => i.decision === "PENDING" && i.forMe) : [],
      others: open ? visible.filter((i) => i.decision === "PENDING" && !i.forMe) : [],
      all: visible,
    };
    const chosen = groups[input.view];
    const pages = Math.max(1, Math.ceil(chosen.length / REVIEW_PAGE_SIZE));
    const page = Math.min(Math.max(1, input.page ?? 1), pages);
    const shown = chosen.slice((page - 1) * REVIEW_PAGE_SIZE, page * REVIEW_PAGE_SIZE);

    const details = await tx.accessReviewItem.findMany({
      where: { tenantId, id: { in: shown.map((i) => i.id) } },
      select: {
        id: true,
        decidedAt: true,
        comment: true,
        byAdministrator: true,
        decidedBy: { select: { displayName: true } },
        request: {
          select: {
            id: true,
            reason: true,
            providedAt: true,
            provisioning: true,
            employee: {
              select: { firstName: true, lastName: true, jobTitle: true, status: true },
            },
            application: { select: { name: true, status: true } },
          },
        },
      },
    });
    const detail = new Map(details.map((d) => [d.id, d]));
    const names = new Map(
      (
        await tx.user.findMany({
          where: { id: { in: [...new Set(visible.flatMap((i) => i.reviewers))] } },
          select: { id: true, displayName: true },
        })
      ).map((u) => [u.id, u.displayName]),
    );
    const nameOf = (ids: string[]) => ids.flatMap((id) => names.get(id) ?? []);

    // Who still has to decide, for administrators to follow up (US-216 criterion 1).
    const waiting = new Map<string, number>();
    if (open && rel.administrator)
      for (const i of visible.filter((v) => v.decision === "PENDING")) {
        const who = nameOf(i.reviewers).join(" or ") || "Access administrators";
        waiting.set(who, (waiting.get(who) ?? 0) + 1);
      }

    return {
      id: review.id,
      name: review.name,
      status: review.status,
      reviewer: review.reviewer,
      application: review.application?.name ?? null,
      dueDate: review.dueDate,
      repeatMonths: review.repeatMonths,
      started: { at: review.createdAt, by: review.startedBy?.displayName ?? null },
      closed: review.closedAt
        ? {
            at: review.closedAt,
            by: review.closedBy?.displayName ?? null,
            reason: review.closedReason,
          }
        : null,
      administrator: rel.administrator,
      counts: tally(visible),
      groups: {
        todo: groups.todo.length,
        others: groups.others.length,
        all: groups.all.length,
      },
      waiting: [...waiting].sort((a, b) => b[1] - a[1]).map(([who, count]) => ({ who, count })),
      page,
      pages,
      items: shown.map((i) => {
        const d = detail.get(i.id)!;
        const { employee, application } = d.request;
        const has = d.request.provisioning === "PROVIDED";
        return {
          id: i.id,
          requestId: d.request.id,
          employee: `${employee.firstName} ${employee.lastName}`,
          jobTitle: employee.jobTitle,
          application: application.name,
          reason: d.request.reason,
          since: d.request.providedAt,
          decision: i.decision,
          by: d.decidedBy?.displayName ?? null,
          byAdministrator: d.byAdministrator,
          at: d.decidedAt,
          comment: d.comment,
          own: i.own,
          reviewers: nameOf(i.reviewers),
          /** Why it cannot be kept, if so (US-215 criterion 6). */
          unusable:
            employee.status === "EXITED"
              ? "has left"
              : application.status !== "ACTIVE"
                ? "application retired"
                : null,
          can: open && has && !i.own && (i.forMe || rel.administrator),
          /** Deciding for somebody who could do it themself: needs a comment. */
          stepIn: !i.forMe && i.reviewers.length > 0,
        };
      }),
    };
  });
}
export type ReviewDetail = NonNullable<Awaited<ReturnType<typeof getReview>>>;
export type ReviewItemView = ReviewDetail["items"][number];

/** For the form that starts a review: applications in use, and the review to repeat. */
export async function reviewChoices(tenantId: string, from: string | null) {
  return withTenant(tenantId, async (tx) => ({
    total: await tx.accessRequest.count({ where: reviewable(tenantId, null) }),
    applications: await tx.application.findMany({
      where: { tenantId, accessRequests: { some: reviewable(tenantId, null) } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    previous: from
      ? await tx.accessReview.findFirst({
          where: { tenantId, id: from },
          select: { name: true, reviewer: true, applicationId: true, repeatMonths: true },
        })
      : null,
  }));
}
