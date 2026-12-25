import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { withTenant, type Tx } from "@/server/db";
import { tenantSwitches } from "@/modules/platform/features/service";
import { SWITCH, approvalContext, approversFor, isAccessAdministrator, ownUserIds } from "./people";
import { isOpen } from "./rules";

/** Reading access requests: my own, those I decide, and all of them for administrators. */

export const REQUEST_PAGE_SIZE = 50;

const row = {
  id: true,
  status: true,
  currentKind: true,
  provisioning: true,
  removalRequestedAt: true,
  preexisting: true,
  reason: true,
  createdAt: true,
  employee: { select: { id: true, firstName: true, lastName: true, status: true } },
  application: { select: { id: true, name: true } },
} as const satisfies Prisma.AccessRequestSelect;

function view(r: Prisma.AccessRequestGetPayload<{ select: typeof row }>) {
  const { employee, ...rest } = r;
  return {
    ...rest,
    employee: { id: employee.id, name: `${employee.firstName} ${employee.lastName}` },
    employeeLeft: employee.status === "EXITED",
  };
}
export type RequestRow = ReturnType<typeof view>;

const mine = (userId: string): Prisma.AccessRequestWhereInput => ({
  employee: { membership: { is: { userId } } },
});

export async function myRequests(tenantId: string, userId: string): Promise<RequestRow[]> {
  const rows = await withTenant(tenantId, (tx) =>
    tx.accessRequest.findMany({
      where: { tenantId, ...mine(userId) },
      select: row,
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  );
  return rows.map(view);
}

/** The applications I can ask for, and whether my account is linked to an employee. */
export async function requestableApplications(tenantId: string, userId: string) {
  return withTenant(tenantId, async (tx) => {
    const employee = await tx.employee.findFirst({
      where: { tenantId, status: { not: "EXITED" }, membership: { is: { userId } } },
      select: { id: true },
    });
    if (!employee) return { linked: false, applications: [] };
    const applications = await tx.application.findMany({
      where: {
        tenantId,
        status: "ACTIVE",
        requestable: true,
        accessRequests: {
          none: {
            employeeId: employee.id,
            OR: [{ status: "PENDING" }, { provisioning: { in: ["TO_DO", "PROVIDED"] } }],
          },
        },
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return { linked: true, applications };
  });
}

/** My request or access for one application that is still in force, for its page. */
export async function myOpenRequest(tenantId: string, userId: string, applicationId: string) {
  return withTenant(tenantId, (tx) =>
    tx.accessRequest.findFirst({
      where: {
        tenantId,
        applicationId,
        ...mine(userId),
        OR: [{ status: "PENDING" }, { provisioning: { in: ["TO_DO", "PROVIDED"] } }],
      },
      select: { id: true, status: true, provisioning: true },
    }),
  );
}

/**
 * Requests waiting for my decision: as manager or owner, and for access administrators
 * also every request nobody else can decide (`forMe` false marks those they could only
 * step in for).
 */
export async function requestsToDecide(tenantId: string, userId: string) {
  return withTenant(tenantId, async (tx) => {
    const administrator = await isAccessAdministrator(tx, tenantId, userId);
    const on = await tenantSwitches(tx, tenantId);
    const me = { membership: { is: { userId } } };
    const asApprover: Prisma.AccessRequestWhereInput[] = [
      ...(on.has(SWITCH.MANAGER)
        ? [{ currentKind: "MANAGER" as const, employee: { manager: { is: me } } }]
        : []),
      ...(on.has(SWITCH.OWNER)
        ? [
            {
              currentKind: "OWNER" as const,
              application: { OR: [{ owner: { is: me } }, { backupOwner: { is: me } }] },
            },
          ]
        : []),
    ];
    const rows = await tx.accessRequest.findMany({
      where: {
        tenantId,
        status: "PENDING",
        ...(administrator ? {} : { OR: asApprover }),
      },
      select: {
        ...row,
        ...approvalContext,
        employee: { select: { ...row.employee.select, ...approvalContext.employee.select } },
        application: {
          select: { ...row.application.select, ...approvalContext.application.select },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    const out: (RequestRow & { forMe: boolean })[] = [];
    for (const r of rows) {
      if (ownUserIds(r).includes(userId)) continue;
      const approvers = await approversFor(tx, tenantId, r.currentKind!, r);
      const forMe = approvers.includes(userId) || (administrator && approvers.length === 0);
      if (forMe || administrator) out.push({ ...view(r), forMe });
    }
    return out;
  });
}

export const ACCESS_VIEWS = ["give", "remove", "current", "all"] as const;
export type AccessView = (typeof ACCESS_VIEWS)[number];

const VIEW_WHERE: Record<AccessView, Prisma.AccessRequestWhereInput> = {
  give: { provisioning: "TO_DO" },
  // Access nobody should have any more: the person left, the application was retired, or
  // an access review found it is not needed (CR-0019).
  remove: {
    provisioning: "PROVIDED",
    OR: [
      { employee: { status: "EXITED" } },
      { application: { status: "RETIRED" } },
      { removalRequestedAt: { not: null } },
    ],
  },
  current: { provisioning: "PROVIDED" },
  all: {},
};

/** Callers must have checked `access_request:provision`. */
export async function accessList(
  tenantId: string,
  input: { view: AccessView; q?: string; page?: number },
) {
  const words = (input.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const page = Math.max(1, Math.min(input.page ?? 1, 1000));
  const search: Prisma.AccessRequestWhereInput[] = words.map((w) => {
    const has = { contains: w, mode: "insensitive" } as const;
    return {
      OR: [
        { employee: { OR: [{ firstName: has }, { lastName: has }, { employeeNumber: has }] } },
        { application: { name: has } },
      ],
    };
  });
  return withTenant(tenantId, async (tx) => {
    const where = { tenantId, AND: [VIEW_WHERE[input.view], ...search] };
    const total = await tx.accessRequest.count({ where });
    const rows = await tx.accessRequest.findMany({
      where,
      select: row,
      // Work lists start with the oldest; the others with the newest.
      orderBy: { createdAt: input.view === "give" || input.view === "remove" ? "asc" : "desc" },
      skip: (page - 1) * REQUEST_PAGE_SIZE,
      take: REQUEST_PAGE_SIZE,
    });
    const counts = {
      give: await tx.accessRequest.count({ where: { tenantId, ...VIEW_WHERE.give } }),
      remove: await tx.accessRequest.count({ where: { tenantId, ...VIEW_WHERE.remove } }),
    };
    return {
      total,
      page,
      pages: Math.max(1, Math.ceil(total / REQUEST_PAGE_SIZE)),
      counts,
      requests: rows.map(view),
    };
  });
}

const userName = { select: { displayName: true } } as const;

/**
 * One request with its steps and what this person may do. Null when it does not exist
 * or is none of their business (US-211 criterion 5): only the employee, people who can
 * decide or have decided, and those who give access see it.
 */
export async function getRequest(
  tenantId: string,
  input: { id: string; userId: string; canProvide: boolean },
) {
  return withTenant(tenantId, async (tx: Tx) => {
    const r = await tx.accessRequest.findFirst({
      where: { tenantId, id: input.id },
      include: {
        employee: {
          select: { ...row.employee.select, ...approvalContext.employee.select, jobTitle: true },
        },
        application: {
          select: {
            ...row.application.select,
            ...approvalContext.application.select,
            status: true,
          },
        },
        approvals: { orderBy: { position: "asc" }, include: { decidedBy: userName } },
        providedBy: userName,
        removedBy: userName,
        reviewItems: {
          where: { decision: { in: ["KEEP", "REMOVE", "NOT_CONFIRMED"] } },
          orderBy: { decidedAt: "asc" },
          include: { decidedBy: userName, review: { select: { name: true } } },
        },
      },
    });
    if (!r) return null;
    const { userId } = input;
    const own = ownUserIds(r).includes(userId);
    const administrator = await isAccessAdministrator(tx, tenantId, userId);
    const approvers = r.currentKind ? await approversFor(tx, tenantId, r.currentKind, r) : [];
    const involved =
      own ||
      administrator ||
      input.canProvide ||
      approvers.includes(userId) ||
      r.approvals.some((a) => a.decidedById === userId);
    if (!involved) return null;

    const waitingFor = await tx.user.findMany({
      where: { id: { in: approvers } },
      select: { displayName: true },
      orderBy: { displayName: "asc" },
    });
    const canDecide = !own && (approvers.includes(userId) || administrator);
    const usable = r.application.status === "ACTIVE" && r.employee.status !== "EXITED";
    return {
      ...view(r),
      jobTitle: r.employee.jobTitle,
      own,
      /** False when the application was retired or the employee left. */
      usable,
      waitingFor: waitingFor.map((u) => u.displayName),
      steps: r.approvals.map((a) => ({
        kind: a.kind,
        status: a.status,
        by: a.decidedBy?.displayName ?? null,
        at: a.decidedAt,
        comment: a.comment,
        byAdministrator: a.byAdministrator,
      })),
      closedReason: r.closedReason,
      /** Why the access is to be removed, when a review found that. */
      removalReason: r.provisioning === "PROVIDED" ? r.removalReason : null,
      reviews: r.reviewItems.map((i) => ({
        id: i.id,
        review: i.review.name,
        decision: i.decision,
        by: i.decidedBy?.displayName ?? null,
        at: i.decidedAt!,
        comment: i.comment,
      })),
      /** Existing access is shown as recorded, not as given (US-218). */
      recordedBy: r.preexisting ? (r.providedBy?.displayName ?? "a former user") : null,
      since: r.preexisting ? r.providedAt : null,
      provided:
        r.providedAt && !r.preexisting
          ? { at: r.providedAt, by: r.providedBy?.displayName ?? null, note: r.providedNote }
          : null,
      removed: r.removedAt
        ? { at: r.removedAt, by: r.removedBy?.displayName ?? null, note: r.removedReason }
        : null,
      can: {
        decide: r.status === "PENDING" && canDecide,
        /** Deciding for someone else, which needs a comment. */
        stepIn: canDecide && !approvers.includes(userId) && r.currentKind !== "ADMIN",
        cancel: isOpen(r) && (own || administrator),
        provide: input.canProvide && r.provisioning === "TO_DO" && usable,
        remove: input.canProvide && r.provisioning === "PROVIDED",
      },
    };
  });
}
export type RequestDetail = NonNullable<Awaited<ReturnType<typeof getRequest>>>;

export async function getAccessPolicy(tenantId: string, applicationId: string) {
  return withTenant(tenantId, (tx) =>
    tx.application.findFirst({
      where: { tenantId, id: applicationId },
      select: { requestable: true, managerApproval: true, ownerApproval: true },
    }),
  );
}
