"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { TEXT_MAX } from "@/modules/access-requests/rules";
import { REPEAT_MONTHS, REVIEW_NAME_MAX } from "@/modules/access-reviews/rules";
import {
  cancelReview,
  closeReview,
  decideAccess,
  startReview,
  type ReviewError,
} from "@/modules/access-reviews/service";
import { requireActionAccess } from "@/modules/platform/auth/current";
import type { ActionKey } from "@/modules/platform/rbac/access";
import { getRequestInfo } from "@/server/request-info";

export interface ReviewFormState {
  error?: string;
  /** What was entered, so the form can show it again after an error. */
  values?: Record<string, string>;
}

const ERRORS: Record<ReviewError, string> = {
  feature_off: "Access reviews are not available in your organisation.",
  not_found: "This review, or part of it, is not yours to decide any more. Reload the page.",
  reviewer_unavailable: "Choose who confirms the access.",
  application_not_found: "This application no longer exists.",
  due_in_past: "Choose a due date from today on.",
  nothing_to_review:
    "There is nothing to review: nobody has access, or it is in another open review.",
  review_ended: "This review has ended. Reload the page.",
  changed_meanwhile: "Somebody changed this in the meantime. Reload the page to see it.",
  own_access: "You cannot confirm your own access.",
  cannot_keep: "This access cannot be kept.",
  comment_required: "Write a short comment: it is needed for this.",
  confirm_undecided: "Tick the box to confirm that undecided access will be removed.",
};

/** Re-check the caller's tenant and permissions inside every action. */
async function actor(action: Extract<ActionKey, `requests.${string}Review`>) {
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { tenantId: user.tenant.id, who: { actorUserId: user.userId, ipAddress } };
}

const read = (formData: FormData, ...names: string[]) =>
  Object.fromEntries(names.map((n) => [n, String(formData.get(n) ?? "")]));

const Comment = z.string().trim().max(TEXT_MAX, `Use at most ${TEXT_MAX} characters.`);

const NewReview = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Give the review a name.")
    .max(REVIEW_NAME_MAX, `Use at most ${REVIEW_NAME_MAX} characters for the name.`),
  reviewer: z.enum(["MANAGER", "OWNER", "ADMIN"], "Choose who confirms the access."),
  applicationId: z.union([z.literal(""), z.uuid("Choose an application.")]),
  dueDate: z.iso.date("Choose a due date."),
  repeatMonths: z.enum(["", ...REPEAT_MONTHS.map(String)], "Choose how often it repeats."),
});

/** Start a review (US-214). */
export async function startReviewAction(
  _prev: ReviewFormState,
  formData: FormData,
): Promise<ReviewFormState> {
  const { tenantId, who } = await actor("requests.startReview");
  const values = read(formData, "name", "reviewer", "applicationId", "dueDate", "repeatMonths");
  const parsed = NewReview.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { applicationId, repeatMonths, ...rest } = parsed.data;
  const result = await startReview(
    tenantId,
    {
      ...rest,
      applicationId: applicationId || null,
      repeatMonths: repeatMonths ? Number(repeatMonths) : null,
    },
    who,
  );
  if (!result.ok) return { error: ERRORS[result.error], values };
  redirect(`/app/requests/reviews/${result.id}?done=started`);
}

/** Save every decision chosen on the page (US-215); rows without a choice are left alone. */
export async function decideReviewAction(
  _prev: ReviewFormState,
  formData: FormData,
): Promise<ReviewFormState> {
  const { tenantId, who } = await actor("requests.decideReview");
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries())
    if (/^(decision|comment):/.test(key)) values[key] = String(value);
  const chosen = Object.keys(values)
    .filter((k) => k.startsWith("decision:"))
    .map((k) => {
      const itemId = k.slice("decision:".length);
      return {
        itemId,
        decision: values[k],
        seen: formData.get(`seen:${itemId}`),
        comment: values[`comment:${itemId}`] ?? "",
      };
    });
  const parsed = z
    .object({
      reviewId: z.uuid(),
      decisions: z
        .array(
          z.object({
            itemId: z.uuid(),
            decision: z.enum(["KEEP", "REMOVE"]),
            seen: z.enum(["PENDING", "KEEP", "REMOVE"]),
            comment: Comment.transform((c) => c || null),
          }),
        )
        .min(1, "Choose Keep or Remove for at least one person.")
        .max(200),
    })
    .safeParse({ reviewId: formData.get("reviewId"), decisions: chosen });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const result = await decideAccess(tenantId, parsed.data, who);
  if (!result.ok)
    return {
      error: `${result.subject ? `${result.subject}: ` : ""}${ERRORS[result.error]} Nothing was saved.`,
      values,
    };
  const view = formData.get("view") === "all" ? "all" : "todo";
  redirect(`/app/requests/reviews/${parsed.data.reviewId}?view=${view}&done=saved`);
}

/** Close a review (US-216). */
export async function closeReviewAction(
  _prev: ReviewFormState,
  formData: FormData,
): Promise<ReviewFormState> {
  const { tenantId, who } = await actor("requests.closeReview");
  const id = z.uuid().safeParse(formData.get("reviewId"));
  if (!id.success) return { error: ERRORS.not_found };
  const result = await closeReview(
    tenantId,
    { reviewId: id.data, confirmUndecided: formData.get("confirm") === "yes" },
    who,
  );
  if (!result.ok) return { error: ERRORS[result.error] };
  redirect(`/app/requests/reviews/${id.data}?view=all&done=closed`);
}

/** Cancel a review started by mistake (US-216). */
export async function cancelReviewAction(
  _prev: ReviewFormState,
  formData: FormData,
): Promise<ReviewFormState> {
  const { tenantId, who } = await actor("requests.cancelReview");
  const values = read(formData, "reason");
  const parsed = z
    .object({ reviewId: z.uuid(), reason: Comment })
    .safeParse({ reviewId: formData.get("reviewId"), ...values });
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { reviewId, reason } = parsed.data;
  const result = await cancelReview(tenantId, { reviewId, reason: reason || null }, who);
  if (!result.ok) return { error: ERRORS[result.error], values };
  redirect(`/app/requests/reviews/${reviewId}?view=all&done=cancelled`);
}
