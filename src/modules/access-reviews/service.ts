import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {
  accessAdministrators,
  approvalContext,
  isAccessAdministrator,
  ownUserIds,
  providers,
} from "@/modules/access-requests/people";
import type { ApprovalKind } from "@/modules/access-requests/rules";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { tenantSwitches } from "@/modules/platform/features/service";
import { notify } from "@/modules/platform/notifications/service";
import { withTenant, type Tx } from "@/server/db";
import { reviewerFinder } from "./people";
import { fromDay, reviewerKinds, toDay, type ReviewDecision } from "./rules";

/**
 * Periodic access reviews: starting, deciding and finishing (US-214 to US-216).
 * Reading is in `queries.ts`.
 *
 * Callers must have checked the permission of the action; which access a person may
 * decide on is checked here. Changes lock the tenant row, like access requests do.
 * A review never removes access itself: it marks the access as to be removed
 * (`AccessRequest.removalRequestedAt`), and removing is recorded there (US-213).
 */

export type ReviewError =
  | "feature_off"
  | "not_found"
  | "reviewer_unavailable"
  | "application_not_found"
  | "due_in_past"
  | "nothing_to_review"
  | "review_ended"
  | "changed_meanwhile"
  | "own_access"
  | "cannot_keep"
  | "comment_required"
  | "confirm_undecided";

type Result<T = object> =
  | ({ ok: true } & T)
  /** `subject` names the access the problem is about, when it is one of many. */
  | { ok: false; error: ReviewError; subject?: string };

class Refused extends Error {
  constructor(
    readonly code: ReviewError,
    readonly subject?: string,
  ) {
    super(code);
  }
}

/** Run a change under the tenant lock; expected problems become typed results. */
async function change<T>(tenantId: string, work: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  try {
    return await withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
      if (!(await tenantSwitches(tx, tenantId)).has("access_requests.reviews"))
        throw new Refused("feature_off");
      return { ok: true, ...(await work(tx)) };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code, subject: err.subject };
    throw err;
  }
}

type Review = { id: string; tenantId: string; name: string };

async function audit(
  tx: Tx,
  review: Review,
  what: string,
  actor: Actor,
  details: Record<string, string | number | boolean | null>,
) {
  await writeAudit(
    {
      action: `access_review.${what}`,
      tenantId: review.tenantId,
      actorUserId: actor.actorUserId,
      entityType: "AccessReview",
      entityId: review.id,
      metadata: { review: review.name, ...details },
      ipAddress: actor.ipAddress,
    },
    tx,
  );
}

async function findReview(tx: Tx, tenantId: string, id: string) {
  const review = await tx.accessReview.findFirst({ where: { tenantId, id } });
  if (!review) throw new Refused("not_found");
  return review;
}

/** Tell the people who remove access that there is something to do. */
async function tellProviders(tx: Tx, review: Review, count: number, actorUserId: string | null) {
  if (count === 0) return;
  await notify(
    {
      tenantId: review.tenantId,
      recipientUserIds: await providers(tx, review.tenantId),
      actorUserId,
      type: "access_review.to_remove",
      title: `Access to remove: ${count}`,
      body: `Found by the review “${review.name}”.`,
      link: "/app/requests/access?view=remove",
    },
    tx,
  );
}

// ─────────────────────────────────────────────────────────────
// Starting (US-214). Callers must have checked that the person is an access administrator.
// ─────────────────────────────────────────────────────────────

export interface NewReview {
  name: string;
  reviewer: ApprovalKind;
  /** Null for every application. */
  applicationId: string | null;
  /** `YYYY-MM-DD` */
  dueDate: string;
  repeatMonths: number | null;
}

/** Access that a new review covers: given, still needed as far as we know, not in review. */
export function reviewable(tenantId: string, applicationId: string | null) {
  return {
    tenantId,
    ...(applicationId ? { applicationId } : {}),
    provisioning: "PROVIDED",
    removalRequestedAt: null,
    employee: { status: { not: "EXITED" } },
    application: { status: "ACTIVE" },
    reviewItems: { none: { review: { status: "OPEN" } } },
  } as const satisfies Prisma.AccessRequestWhereInput;
}

export async function startReview(
  tenantId: string,
  input: NewReview,
  actor: Actor,
  now = new Date(),
): Promise<Result<{ id: string; count: number }>> {
  return change(tenantId, async (tx) => {
    if (!reviewerKinds(await tenantSwitches(tx, tenantId)).includes(input.reviewer))
      throw new Refused("reviewer_unavailable");
    if (input.dueDate < toDay(now)) throw new Refused("due_in_past");
    const application = input.applicationId
      ? await tx.application.findFirst({ where: { tenantId, id: input.applicationId } })
      : null;
    if (input.applicationId && !application) throw new Refused("application_not_found");

    const access = await tx.accessRequest.findMany({
      where: reviewable(tenantId, input.applicationId),
      select: { id: true, ...approvalContext },
    });
    if (access.length === 0) throw new Refused("nothing_to_review");
    const review = await tx.accessReview.create({
      data: {
        tenantId,
        name: input.name,
        reviewer: input.reviewer,
        applicationId: input.applicationId,
        dueDate: fromDay(input.dueDate),
        repeatMonths: input.repeatMonths,
        startedById: actor.actorUserId,
      },
    });
    await tx.accessReviewItem.createMany({
      data: access.map((a) => ({ tenantId, reviewId: review.id, requestId: a.id })),
    });
    await audit(tx, review, "started", actor, {
      application: application?.name ?? "All applications",
      reviewer: input.reviewer,
      due: input.dueDate,
      access: access.length,
    });

    const reviewersOf = await reviewerFinder(tx, tenantId);
    const recipients = new Set<string>();
    let forAdministrators = false;
    for (const a of access) {
      const people = reviewersOf(input.reviewer, a);
      people.forEach((id) => recipients.add(id));
      if (people.length === 0) forAdministrators = true;
    }
    if (forAdministrators)
      (await accessAdministrators(tx, tenantId)).forEach((id) => recipients.add(id));
    await notify(
      {
        tenantId,
        recipientUserIds: [...recipients],
        actorUserId: actor.actorUserId,
        type: "access_review.started",
        title: `Please confirm who still needs access: ${input.name}`,
        body: `Due on ${input.dueDate}.`,
        link: `/app/requests/reviews/${review.id}`,
      },
      tx,
    );
    return { id: review.id, count: access.length };
  });
}

// ─────────────────────────────────────────────────────────────
// Deciding (US-215)
// ─────────────────────────────────────────────────────────────

export interface ItemDecision {
  itemId: string;
  /** The decision the person saw, so a form never overwrites a newer one. */
  seen: ReviewDecision;
  decision: "KEEP" | "REMOVE";
  comment: string | null;
}

/** Save several decisions together; if one is refused, none is saved. */
export async function decideAccess(
  tenantId: string,
  input: { reviewId: string; decisions: ItemDecision[] },
  actor: Actor,
): Promise<Result<{ saved: number }>> {
  const me = actor.actorUserId;
  return change(tenantId, async (tx) => {
    const review = await findReview(tx, tenantId, input.reviewId);
    const items = await tx.accessReviewItem.findMany({
      where: { tenantId, reviewId: review.id, id: { in: input.decisions.map((d) => d.itemId) } },
      include: {
        request: {
          select: {
            provisioning: true,
            ...approvalContext,
            employee: {
              select: {
                ...approvalContext.employee.select,
                firstName: true,
                lastName: true,
                status: true,
              },
            },
            application: {
              select: { ...approvalContext.application.select, name: true, status: true },
            },
          },
        },
      },
    });
    const byId = new Map(items.map((i) => [i.id, i]));
    const administrator = await isAccessAdministrator(tx, tenantId, me);
    const reviewersOf = await reviewerFinder(tx, tenantId);
    const now = new Date();
    let saved = 0;
    let toRemove = 0;

    for (const d of input.decisions) {
      const item = byId.get(d.itemId);
      if (!item) throw new Refused("not_found");
      const { employee, application } = item.request;
      const person = `${employee.firstName} ${employee.lastName}`;
      const subject = `${person}, ${application.name}`;
      const own = ownUserIds(item.request).includes(me);
      const reviewers = reviewersOf(review.reviewer, item.request);
      const reviewer = reviewers.includes(me);
      // Others must not learn about the access, except the employee themself.
      if (!reviewer && !administrator) throw new Refused(own ? "own_access" : "not_found");
      if (own) throw new Refused("own_access", subject);
      if (review.status !== "OPEN") throw new Refused("review_ended");
      if (item.decision === d.decision && item.comment === d.comment) continue;
      if (item.decision !== d.seen || item.request.provisioning !== "PROVIDED")
        throw new Refused("changed_meanwhile", subject);
      if (
        d.decision === "KEEP" &&
        (employee.status === "EXITED" || application.status !== "ACTIVE")
      )
        throw new Refused("cannot_keep", subject);
      // Deciding for somebody who could do it themself.
      if (!reviewer && reviewers.length > 0 && !d.comment)
        throw new Refused("comment_required", subject);

      const byAdministrator = !reviewer && review.reviewer !== "ADMIN";
      await tx.accessReviewItem.update({
        where: { id: item.id },
        data: {
          decision: d.decision,
          decidedById: me,
          decidedAt: now,
          comment: d.comment,
          byAdministrator,
        },
      });
      const remove = d.decision === "REMOVE";
      await tx.accessRequest.update({
        where: { id: item.requestId },
        data: {
          removalRequestedAt: remove ? now : null,
          removalReason: remove ? (d.comment ?? `Not needed any more (${review.name})`) : null,
        },
      });
      await audit(tx, review, remove ? "marked_for_removal" : "kept", actor, {
        employee: person,
        application: application.name,
        ...(d.comment ? { comment: d.comment } : {}),
        ...(byAdministrator ? { byAdministrator } : {}),
      });
      saved++;
      if (remove && item.decision !== "REMOVE") toRemove++;
    }
    await tellProviders(tx, review, toRemove, me);
    return { saved };
  });
}

// ─────────────────────────────────────────────────────────────
// Finishing (US-216). Callers must have checked that the person is an access administrator.
// ─────────────────────────────────────────────────────────────

/** Close a review: whatever nobody confirmed is to be removed. */
export async function closeReview(
  tenantId: string,
  input: { reviewId: string; confirmUndecided: boolean },
  actor: Actor,
): Promise<Result<{ notConfirmed: number }>> {
  return change(tenantId, async (tx) => {
    const review = await findReview(tx, tenantId, input.reviewId);
    if (review.status !== "OPEN") throw new Refused("review_ended");
    const undecided = await tx.accessReviewItem.findMany({
      where: { tenantId, reviewId: review.id, decision: "PENDING" },
      select: { requestId: true },
    });
    if (undecided.length > 0 && !input.confirmUndecided) throw new Refused("confirm_undecided");
    const now = new Date();
    await tx.accessReviewItem.updateMany({
      where: { tenantId, reviewId: review.id, decision: "PENDING" },
      data: { decision: "NOT_CONFIRMED", decidedAt: now },
    });
    await tx.accessRequest.updateMany({
      where: {
        tenantId,
        provisioning: "PROVIDED",
        reviewItems: { some: { reviewId: review.id, decision: "NOT_CONFIRMED" } },
      },
      data: { removalRequestedAt: now, removalReason: `Not confirmed (${review.name})` },
    });
    await tx.accessReview.update({
      where: { id: review.id },
      data: { status: "CLOSED", closedAt: now, closedById: actor.actorUserId },
    });
    await audit(tx, review, "closed", actor, { notConfirmed: undecided.length });
    // Whoever closes the review may also be the one to remove access, so tell them too.
    await tellProviders(tx, review, undecided.length, null);
    return { notConfirmed: undecided.length };
  });
}

/** Stop a review that should not have been started; undecided access stays as it is. */
export async function cancelReview(
  tenantId: string,
  input: { reviewId: string; reason: string | null },
  actor: Actor,
): Promise<Result> {
  return change(tenantId, async (tx) => {
    const review = await findReview(tx, tenantId, input.reviewId);
    if (review.status !== "OPEN") throw new Refused("review_ended");
    if (!input.reason) throw new Refused("comment_required");
    await tx.accessReview.update({
      where: { id: review.id },
      data: {
        status: "CANCELLED",
        closedAt: new Date(),
        closedById: actor.actorUserId,
        closedReason: input.reason,
      },
    });
    await audit(tx, review, "cancelled", actor, { reason: input.reason });
    return {};
  });
}
