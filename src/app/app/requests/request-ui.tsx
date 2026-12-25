import Link from "next/link";
import { Badge, type Tone } from "@/components/badge";
import { formatDateTime } from "@/components/page-shell";
import type { RequestRow } from "@/modules/access-requests/queries";
import type { ApprovalKind, Provisioning, RequestStatus } from "@/modules/access-requests/rules";
import { hasFeature, hasPermissions, type CurrentUser } from "@/modules/platform/auth/current";

/** Pieces shared by the access request pages: labels, badges, tabs and the table. */

export const KIND_LABELS: Record<ApprovalKind, string> = {
  MANAGER: "Manager",
  OWNER: "Application owner",
  ADMIN: "Access administrator",
};

const STATUS: Record<RequestStatus, [Tone, string]> = {
  PENDING: ["amber", "Waiting"],
  APPROVED: ["green", "Approved"],
  REJECTED: ["red", "Rejected"],
  CANCELLED: ["grey", "Cancelled"],
};
const PROVISIONING: Record<Exclude<Provisioning, "NONE">, [Tone, string]> = {
  TO_DO: ["amber", "Being set up"],
  PROVIDED: ["green", "Has access"],
  REMOVED: ["grey", "Removed"],
};

export function ApprovalBadge({
  status,
  currentKind,
  preexisting,
}: {
  status: RequestStatus;
  currentKind: ApprovalKind | null;
  preexisting: boolean;
}) {
  // Nobody approved it in Nexora, so it must not look approved (US-218).
  if (preexisting) return <Badge tone="grey">Existing access</Badge>;
  const [tone, label] = STATUS[status];
  return (
    <Badge tone={tone}>
      {currentKind ? `Waiting: ${KIND_LABELS[currentKind].toLowerCase()}` : label}
    </Badge>
  );
}

export function AccessBadge({
  provisioning,
  toRemove = false,
}: {
  provisioning: Provisioning;
  toRemove?: boolean;
}) {
  if (provisioning === "NONE") return <span className="text-zinc-500">—</span>;
  if (provisioning === "PROVIDED" && toRemove) return <Badge tone="red">To be removed</Badge>;
  const [tone, label] = PROVISIONING[provisioning];
  return <Badge tone={tone}>{label}</Badge>;
}

/** The areas of access requests this person can use. */
export function RequestTabs({ user, active }: { user: CurrentUser; active: string }) {
  const tabs = [
    { href: "/app/requests", label: "My requests", show: true },
    {
      href: "/app/requests/approvals",
      label: "To approve",
      show: hasPermissions(user, "access_request:approve"),
    },
    {
      href: "/app/requests/reviews",
      label: "Access reviews",
      show:
        hasPermissions(user, "access_request:approve") &&
        hasFeature(user, "access_requests.reviews"),
    },
    {
      href: "/app/requests/access",
      label: "Give and remove access",
      show: hasPermissions(user, "access_request:provision"),
    },
  ].filter((t) => t.show);
  if (tabs.length < 2) return null;
  return <TabLinks label="Access requests" tabs={tabs} active={active} />;
}

export function TabLinks({
  label,
  tabs,
  active,
}: {
  label: string;
  tabs: { href: string; label: string }[];
  active: string;
}) {
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap gap-4 border-b border-zinc-200 text-sm dark:border-zinc-800"
    >
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === active ? "page" : undefined}
          className={`-mb-px border-b-2 px-1 py-2 ${
            t.href === active
              ? "border-blue-600 font-medium text-blue-700 dark:text-blue-300"
              : "border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function RequestTable({
  requests,
  empty,
  showEmployee = true,
}: {
  requests: (RequestRow & { forMe?: boolean })[];
  empty: string;
  showEmployee?: boolean;
}) {
  if (requests.length === 0)
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
        {empty}
      </p>
    );
  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
          <tr>
            <th className="px-4 py-3 font-medium">Application</th>
            {showEmployee ? <th className="px-4 py-3 font-medium">Employee</th> : null}
            <th className="px-4 py-3 font-medium">Requested</th>
            <th className="px-4 py-3 font-medium">Approval</th>
            <th className="px-4 py-3 font-medium">Access</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {requests.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-3">
                <Link
                  href={`/app/requests/${r.id}`}
                  className="font-medium text-blue-600 hover:underline"
                >
                  {r.application.name}
                </Link>
                <div className="max-w-xs truncate text-xs text-zinc-500">{r.reason}</div>
              </td>
              {showEmployee ? (
                <td className="px-4 py-3">
                  {r.employee.name}
                  {r.employeeLeft ? (
                    <span className="text-xs text-red-700 dark:text-red-300"> (left)</span>
                  ) : null}
                </td>
              ) : null}
              <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
              <td className="px-4 py-3">
                <ApprovalBadge
                  status={r.status}
                  currentKind={r.currentKind}
                  preexisting={r.preexisting}
                />
              </td>
              <td className="px-4 py-3">
                <AccessBadge
                  provisioning={r.provisioning}
                  toRemove={r.removalRequestedAt !== null}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
