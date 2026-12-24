import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { withTenant, type Tx } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { tenantSwitches } from "@/modules/platform/features/service";
import { notify } from "@/modules/platform/notifications/service";
import {
  accessAdministrators,
  approvalContext,
  approversFor,
  isAccessAdministrator,
  ownUserIds,
  providers,
} from "./people";
import {
  POLICY_FIELDS,
  approvalSteps,
  isOpen,
  type AccessPolicy,
  type ApprovalKind,
} from "./rules";

/**
 * Requests for access to applications: sending, approving, giving and removing
 * (US-210 to US-213). Reading is in `queries.ts`.
 *
 * Callers must have checked the permission of the action; the rules about *which*
 * requests a person may touch are checked here. Changes lock the tenant row, as
 * employee and application changes do, so two decisions never run at once.
 * Approval (`status`) and what really happened (`provisioning`) are separate.
 */

export type RequestError =
  | "feature_off"
  | "not_found"
  | "not_linked"
  | "application_unavailable"
  | "already_open"
  | "already_decided"
  | "own_request"
  | "comment_required"
  | "invalid_state";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: RequestError };

class Refused extends Error {
  constructor(readonly code: RequestError) {
    super(code);
  }
}

/** Run a change under the tenant lock; expected problems become typed results. */
async function change<T>(tenantId: string, work: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  try {
    return await withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
      if (!(await tenantSwitches(tx, tenantId)).has("access_requests"))
        throw new Refused("feature_off");
      return { ok: true, ...(await work(tx)) };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code };
    throw err;
  }
}

const loaded = {
  id: true,
  tenantId: true,
  status: true,
  provisioning: true,
  currentKind: true,
  ...approvalContext,
  employee: {
    select: { ...approvalContext.employee.select, firstName: true, lastName: true, status: true },
  },
  application: { select: { ...approvalContext.application.select, name: true, status: true } },
  approvals: { orderBy: { position: "asc" } },
} as const satisfies Prisma.AccessRequestSelect;
type Loaded = Prisma.AccessRequestGetPayload<{ select: typeof loaded }>;

async function load(tx: Tx, tenantId: string, id: string): Promise<Loaded> {
  const r = await tx.accessRequest.findFirst({ where: { tenantId, id }, select: loaded });
  if (!r) throw new Refused("not_found");
  return r;
}

const personOf = (r: Loaded) => `${r.employee.firstName} ${r.employee.lastName}`;

async function audit(
  tx: Tx,
  r: Loaded,
  what: string,
  actor: Actor,
  details: Record<string, string | boolean | null> = {},
) {
  await writeAudit(
    {
      action: `access_request.${what}`,
      tenantId: r.tenantId,
      actorUserId: actor.actorUserId,
      entityType: "AccessRequest",
      entityId: r.id,
      metadata: { application: r.application.name, employee: personOf(r), ...details },
      ipAddress: actor.ipAddress,
    },
    tx,
  );
}

async function tell(
  tx: Tx,
  r: Loaded,
  recipientUserIds: string[],
  actor: Actor,
  n: { type: string; title: string; body?: string | null },
) {
  await notify(
    {
      tenantId: r.tenantId,
      recipientUserIds,
      actorUserId: actor.actorUserId,
      type: `access_request.${n.type}`,
      title: n.title,
      body: n.body ?? undefined,
      link: `/app/requests/${r.id}`,
    },
    tx,
  );
}

/** Tell whoever can decide the current step; access administrators when nobody else can. */
async function askApprovers(tx: Tx, r: Loaded, kind: ApprovalKind, actor: Actor) {
  const approvers = await approversFor(tx, r.tenantId, kind, r);
  const own = ownUserIds(r);
  await tell(
    tx,
    r,
    approvers.length > 0
      ? approvers
      : (await accessAdministrators(tx, r.tenantId)).filter((id) => !own.includes(id)),
    actor,
    { type: "approval_needed", title: `${personOf(r)} requests access to ${r.application.name}` },
  );
}

// ─────────────────────────────────────────────────────────────
// Access policy (US-210)
// ─────────────────────────────────────────────────────────────

/**
 * Callers must have checked `application:manage`. An approval the organisation does not
 * have is not shown in the form, so its stored value is kept.
 */
export async function setAccessPolicy(
  tenantId: string,
  applicationId: string,
  input: AccessPolicy,
  actor: Actor,
): Promise<Result<{ changed: boolean }>> {
  return change(tenantId, async (tx) => {
    const before = await tx.application.findFirst({
      where: { tenantId, id: applicationId },
      select: { requestable: true, managerApproval: true, ownerApproval: true },
    });
    if (!before) throw new Refused("not_found");
    const on = await tenantSwitches(tx, tenantId);
    const after: AccessPolicy = {
      requestable: input.requestable,
      managerApproval: on.has("access_requests.manager_approval")
        ? input.managerApproval
        : before.managerApproval,
      ownerApproval: on.has("access_requests.owner_approval")
        ? input.ownerApproval
        : before.ownerApproval,
    };
    const changed = POLICY_FIELDS.filter((k) => before[k] !== after[k]);
    if (changed.length === 0) return { changed: false };
    await tx.application.update({ where: { id: applicationId }, data: after });
    await writeAudit(
      {
        action: "application.access_policy.updated",
        tenantId,
        actorUserId: actor.actorUserId,
        entityType: "Application",
        entityId: applicationId,
        metadata: {
          before: Object.fromEntries(changed.map((k) => [k, before[k]])),
          after: Object.fromEntries(changed.map((k) => [k, after[k]])),
        },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    return { changed: true };
  });
}

// ─────────────────────────────────────────────────────────────
// Sending and cancelling (US-211)
// ─────────────────────────────────────────────────────────────

export async function submitRequest(
  tenantId: string,
  input: { applicationId: string; reason: string },
  actor: Actor,
): Promise<Result<{ id: string }>> {
  return change(tenantId, async (tx) => {
    const employee = await tx.employee.findFirst({
      where: {
        tenantId,
        status: { not: "EXITED" },
        membership: { is: { tenantId, userId: actor.actorUserId } },
      },
      select: { id: true },
    });
    if (!employee) throw new Refused("not_linked");
    const application = await tx.application.findFirst({
      where: { tenantId, id: input.applicationId, status: "ACTIVE", requestable: true },
    });
    if (!application) throw new Refused("application_unavailable");
    // The tenant lock makes this check reliable; a unique index backs it up.
    const open = await tx.accessRequest.count({
      where: {
        tenantId,
        employeeId: employee.id,
        applicationId: application.id,
        OR: [{ status: "PENDING" }, { provisioning: { in: ["TO_DO", "PROVIDED"] } }],
      },
    });
    if (open > 0) throw new Refused("already_open");

    const steps = approvalSteps(application, await tenantSwitches(tx, tenantId));
    const { id } = await tx.accessRequest.create({
      data: {
        tenantId,
        employeeId: employee.id,
        applicationId: application.id,
        requestedById: actor.actorUserId,
        reason: input.reason.trim(),
        currentKind: steps[0],
        approvals: { create: steps.map((kind, position) => ({ tenantId, kind, position })) },
      },
      select: { id: true },
    });
    const r = await load(tx, tenantId, id);
    await audit(tx, r, "submitted", actor, { reason: input.reason.trim() });
    await askApprovers(tx, r, steps[0], actor);
    return { id };
  });
}

/** By the employee, or by an access administrator with a reason, until access is given. */
export async function cancelRequest(
  tenantId: string,
  input: { requestId: string; reason: string | null },
  actor: Actor,
): Promise<Result> {
  return change(tenantId, async (tx) => {
    const r = await load(tx, tenantId, input.requestId);
    const own = ownUserIds(r).includes(actor.actorUserId);
    if (!own && !(await isAccessAdministrator(tx, tenantId, actor.actorUserId)))
      throw new Refused("not_found");
    if (!isOpen(r)) throw new Refused("invalid_state");
    if (!own && !input.reason) throw new Refused("comment_required");
    await cancel(tx, r, input.reason, actor);
    return {};
  });
}

async function cancel(tx: Tx, r: Loaded, reason: string | null, actor: Actor) {
  await tx.accessRequest.update({
    where: { id: r.id },
    data: { status: "CANCELLED", currentKind: null, provisioning: "NONE", closedReason: reason },
  });
  await audit(tx, r, "cancelled", actor, reason ? { reason } : {});
  await tell(tx, r, ownUserIds(r), actor, {
    type: "cancelled",
    title: `Your request for ${r.application.name} was cancelled`,
    body: reason,
  });
}

// ─────────────────────────────────────────────────────────────
// Deciding (US-212)
// ─────────────────────────────────────────────────────────────

export interface Decision {
  requestId: string;
  /** The step the person saw, so a repeated click never decides the next one. */
  kind: ApprovalKind;
  approve: boolean;
  comment: string | null;
}

export async function decideRequest(
  tenantId: string,
  input: Decision,
  actor: Actor,
): Promise<Result<{ outcome: "approved" | "rejected" | "next" }>> {
  const me = actor.actorUserId;
  return change(tenantId, async (tx) => {
    const r = await load(tx, tenantId, input.requestId);
    const approver = (await approversFor(tx, tenantId, input.kind, r)).includes(me);
    const administrator = await isAccessAdministrator(tx, tenantId, me);
    const own = ownUserIds(r).includes(me);
    if (!approver && !administrator) {
      // Others must not learn that the request exists, except the employee themself.
      throw new Refused(own ? "own_request" : "not_found");
    }
    if (own) throw new Refused("own_request");
    if (r.status !== "PENDING" || r.currentKind !== input.kind)
      throw new Refused("already_decided");

    // An administrator deciding a step that is somebody else's to decide.
    const steppingIn = !approver && input.kind !== "ADMIN";
    if ((!input.approve || steppingIn) && !input.comment) throw new Refused("comment_required");
    // A request that can no longer be carried out can be rejected, not approved.
    if (input.approve && (r.application.status !== "ACTIVE" || r.employee.status === "EXITED"))
      throw new Refused("application_unavailable");

    const now = new Date();
    const record = async (kind: ApprovalKind, byAdministrator: boolean) => {
      await tx.accessApproval.update({
        where: { requestId_kind: { requestId: r.id, kind } },
        data: {
          status: input.approve ? "APPROVED" : "REJECTED",
          decidedById: me,
          decidedAt: now,
          comment: input.comment,
          byAdministrator,
        },
      });
      await audit(tx, r, input.approve ? "approved" : "rejected", actor, {
        step: kind,
        ...(input.comment ? { comment: input.comment } : {}),
        ...(byAdministrator ? { byAdministrator } : {}),
      });
    };
    await record(input.kind, steppingIn);

    if (!input.approve) {
      await tx.accessRequest.update({
        where: { id: r.id },
        data: { status: "REJECTED", currentKind: null },
      });
      await tell(tx, r, ownUserIds(r), actor, {
        type: "rejected",
        title: `Your request for ${r.application.name} was rejected`,
        body: input.comment,
      });
      return { outcome: "rejected" as const };
    }

    // Someone who is both manager and owner decides once (US-212 criterion 1).
    const at = r.approvals.findIndex((a) => a.kind === input.kind);
    let next = r.approvals[at + 1];
    for (let i = at + 1; next; next = r.approvals[++i]) {
      if (!(await approversFor(tx, tenantId, next.kind, r)).includes(me)) break;
      await record(next.kind, false);
    }
    if (next) {
      await tx.accessRequest.update({ where: { id: r.id }, data: { currentKind: next.kind } });
      await askApprovers(tx, r, next.kind, actor);
      return { outcome: "next" as const };
    }
    await tx.accessRequest.update({
      where: { id: r.id },
      data: { status: "APPROVED", currentKind: null, provisioning: "TO_DO" },
    });
    const own_ = ownUserIds(r);
    await tell(tx, r, own_, actor, {
      type: "approved",
      title: `Your request for ${r.application.name} was approved`,
      body: "You will be told when access has been set up.",
    });
    await tell(
      tx,
      r,
      (await providers(tx, tenantId)).filter((id) => !own_.includes(id)),
      actor,
      {
        type: "to_provide",
        title: `Set up ${r.application.name} for ${personOf(r)}`,
        body: "The request is approved.",
      },
    );
    return { outcome: "approved" as const };
  });
}

// ─────────────────────────────────────────────────────────────
// Giving and removing (US-213). Callers must have checked `access_request:provision`.
// ─────────────────────────────────────────────────────────────

export async function recordProvided(
  tenantId: string,
  input: { requestId: string; note: string | null },
  actor: Actor,
): Promise<Result> {
  return change(tenantId, async (tx) => {
    const r = await load(tx, tenantId, input.requestId);
    if (r.provisioning !== "TO_DO") throw new Refused("invalid_state");
    if (r.application.status !== "ACTIVE" || r.employee.status === "EXITED")
      throw new Refused("application_unavailable");
    await tx.accessRequest.update({
      where: { id: r.id },
      data: {
        provisioning: "PROVIDED",
        providedAt: new Date(),
        providedById: actor.actorUserId,
        providedNote: input.note,
      },
    });
    await audit(tx, r, "provided", actor, input.note ? { note: input.note } : {});
    await tell(tx, r, ownUserIds(r), actor, {
      type: "provided",
      title: `You now have access to ${r.application.name}`,
      body: input.note,
    });
    return {};
  });
}

export async function recordRemoved(
  tenantId: string,
  input: { requestId: string; reason: string | null },
  actor: Actor,
): Promise<Result> {
  return change(tenantId, async (tx) => {
    const r = await load(tx, tenantId, input.requestId);
    if (r.provisioning !== "PROVIDED") throw new Refused("invalid_state");
    if (!input.reason) throw new Refused("comment_required");
    await tx.accessRequest.update({
      where: { id: r.id },
      data: {
        provisioning: "REMOVED",
        removedAt: new Date(),
        removedById: actor.actorUserId,
        removedReason: input.reason,
      },
    });
    // An open review need not ask about this access any more (US-215).
    await tx.accessReviewItem.updateMany({
      where: { tenantId, requestId: r.id, decision: "PENDING", review: { status: "OPEN" } },
      data: { decision: "GONE", decidedAt: new Date() },
    });
    await audit(tx, r, "removed", actor, { reason: input.reason });
    await tell(tx, r, ownUserIds(r), actor, {
      type: "removed",
      title: `Your access to ${r.application.name} was removed`,
      body: input.reason,
    });
    return {};
  });
}

/**
 * For the employees module, inside the change that marks someone as left: cancels
 * their open requests and tells administrators about access still to remove.
 */
export async function closeForLeaver(tx: Tx, tenantId: string, employeeId: string, actor: Actor) {
  const requests = await tx.accessRequest.findMany({
    where: { tenantId, employeeId },
    select: loaded,
  });
  for (const r of requests.filter(isOpen)) await cancel(tx, r, "The employee left.", actor);
  const left = requests.filter((r) => r.provisioning === "PROVIDED");
  if (left.length === 0 || !(await tenantSwitches(tx, tenantId)).has("access_requests")) return;
  await notify(
    {
      tenantId,
      recipientUserIds: await providers(tx, tenantId),
      // Whoever records the exit may also be the one to remove access, so tell them too.
      actorUserId: null,
      type: "access_request.to_remove",
      title: `Remove access: ${personOf(left[0])} has left`,
      body: left.map((r) => r.application.name).join(", "),
      link: "/app/requests/access?view=remove",
    },
    tx,
  );
}
