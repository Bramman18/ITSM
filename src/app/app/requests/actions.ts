"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { REASON_MIN, TEXT_MAX } from "@/modules/access-requests/rules";
import {
  cancelRequest,
  decideRequest,
  recordProvided,
  recordRemoved,
  submitRequest,
  type RequestError,
} from "@/modules/access-requests/service";
import { requireActionAccess } from "@/modules/platform/auth/current";
import type { ActionKey } from "@/modules/platform/rbac/access";
import { getRequestInfo } from "@/server/request-info";

export interface RequestFormState {
  error?: string;
  /** What was typed, so the form can show it again after an error. */
  values?: { applicationId?: string; text: string };
}

const ERRORS: Record<RequestError, string> = {
  feature_off: "Access requests are not available in your organisation.",
  not_found: "This request no longer exists.",
  not_linked: "Your account is not linked to an employee record. Ask your administrator.",
  application_unavailable: "The application is not available any more, or the employee has left.",
  already_open: "You already have access to this application, or a request for it.",
  already_decided: "This step has already been decided. Reload the page to see the result.",
  own_request: "You cannot decide on your own request.",
  comment_required: "Write a short comment: it is needed for this decision.",
  invalid_state: "The request has changed in the meantime. Reload the page.",
};

const Text = z.string().trim().max(TEXT_MAX, `Use at most ${TEXT_MAX} characters.`);
const Id = z.uuid();

/** Re-check the caller's tenant and permissions inside every action. */
async function actor(action: Extract<ActionKey, `requests.${string}`>) {
  const user = await requireActionAccess(action);
  const { ipAddress } = await getRequestInfo();
  return { tenantId: user.tenant.id, who: { actorUserId: user.userId, ipAddress } };
}

/** The request and the comment, reason or note of the small forms on its page. */
function read(formData: FormData) {
  const text = String(formData.get("text") ?? "");
  const parsed = z
    .object({ requestId: Id, text: Text })
    .safeParse({ requestId: formData.get("requestId"), text });
  return parsed.success
    ? { ok: true as const, text, requestId: parsed.data.requestId, note: parsed.data.text || null }
    : { ok: false as const, state: { error: parsed.error.issues[0].message, values: { text } } };
}

/** Send a request (US-211). */
export async function submitRequestAction(
  _prev: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const { tenantId, who } = await actor("requests.submit");
  const values = {
    applicationId: String(formData.get("applicationId") ?? ""),
    text: String(formData.get("text") ?? ""),
  };
  const parsed = z
    .object({
      applicationId: z.uuid("Choose an application."),
      text: Text.min(REASON_MIN, "Say briefly why you need it."),
    })
    .safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const result = await submitRequest(
    tenantId,
    { applicationId: parsed.data.applicationId, reason: parsed.data.text },
    who,
  );
  if (!result.ok) return { error: ERRORS[result.error], values };
  redirect(`/app/requests/${result.id}?done=sent`);
}

export async function cancelRequestAction(
  _prev: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const { tenantId, who } = await actor("requests.cancel");
  const input = read(formData);
  if (!input.ok) return input.state;
  const result = await cancelRequest(
    tenantId,
    { requestId: input.requestId, reason: input.note },
    who,
  );
  if (!result.ok) return { error: ERRORS[result.error], values: { text: input.text } };
  redirect(`/app/requests/${input.requestId}?done=cancelled`);
}

/** Approve or reject the step shown on the page (US-212). */
export async function decideRequestAction(
  _prev: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const { tenantId, who } = await actor("requests.decide");
  const input = read(formData);
  if (!input.ok) return input.state;
  const values = { text: input.text };
  const choice = z
    .object({
      kind: z.enum(["MANAGER", "OWNER", "ADMIN"]),
      decision: z.enum(["approve", "reject"]),
    })
    .safeParse({ kind: formData.get("kind"), decision: formData.get("decision") });
  if (!choice.success) return { error: "Choose Approve or Reject.", values };
  const result = await decideRequest(
    tenantId,
    {
      requestId: input.requestId,
      kind: choice.data.kind,
      approve: choice.data.decision === "approve",
      comment: input.note,
    },
    who,
  );
  if (!result.ok) return { error: ERRORS[result.error], values };
  redirect(`/app/requests/${input.requestId}?done=decided`);
}

/** Record that access was given (US-213). */
export async function provideAccessAction(
  _prev: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const { tenantId, who } = await actor("requests.provide");
  const input = read(formData);
  if (!input.ok) return input.state;
  const result = await recordProvided(
    tenantId,
    { requestId: input.requestId, note: input.note },
    who,
  );
  if (!result.ok) return { error: ERRORS[result.error], values: { text: input.text } };
  redirect(`/app/requests/${input.requestId}?done=provided`);
}

/** Record that access was taken away (US-213). */
export async function removeAccessAction(
  _prev: RequestFormState,
  formData: FormData,
): Promise<RequestFormState> {
  const { tenantId, who } = await actor("requests.remove");
  const input = read(formData);
  if (!input.ok) return input.state;
  const result = await recordRemoved(
    tenantId,
    { requestId: input.requestId, reason: input.note },
    who,
  );
  if (!result.ok) return { error: ERRORS[result.error], values: { text: input.text } };
  redirect(`/app/requests/${input.requestId}?done=removed`);
}
