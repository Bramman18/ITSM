import "server-only";
import { accessList, requestsToDecide } from "@/modules/access-requests/queries";
import { listReviews } from "@/modules/access-reviews/queries";
import { listAssets } from "@/modules/assets/queries";
import { myTasks } from "@/modules/checklists/queries";
import { isOverdue } from "@/modules/checklists/rules";
import { listLicences } from "@/modules/licences/queries";
import { ENDING_SOON_DAYS } from "@/modules/licences/rules";
import { hasFeature, hasPermissions, type CurrentUser } from "@/modules/platform/auth/current";

export interface Attention {
  text: string;
  href: string;
  /** Overdue, or already going wrong. */
  urgent?: boolean;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * What waits for this person, for the home page (US-125). Every line leads to the page
 * that shows it, so each uses the same permission and the same query as that page.
 */
export async function attentionFor(user: CurrentUser, now = new Date()): Promise<Attention[]> {
  if (!user.tenant) return [];
  const id = user.tenant.id;
  const line = (n: number, one: string, many: string, href: string, urgent = false) =>
    n > 0 ? [{ text: count(n, one, many), href, urgent }] : [];

  const approve = hasPermissions(user, "access_request:approve");
  const licences = hasPermissions(user, "asset:manage") && hasFeature(user, "assets.licences");
  const parts: (Promise<Attention[]> | false)[] = [
    approve &&
      requestsToDecide(id, user.userId).then((rows) =>
        line(
          rows.filter((r) => r.forMe).length,
          "request to approve",
          "requests to approve",
          "/app/requests/approvals",
        ),
      ),
    approve &&
      hasFeature(user, "access_requests.reviews") &&
      listReviews(id, user.userId).then(({ reviews }) =>
        line(
          reviews.reduce((sum, r) => sum + r.forMe, 0),
          "person's access to review",
          "people's access to review",
          "/app/requests/reviews",
        ),
      ),
    hasPermissions(user, "access_request:provision") &&
      accessList(id, { view: "give" }).then(({ counts }) => [
        ...line(
          counts.give,
          "approved request: give the access",
          "approved requests: give the access",
          "/app/requests/access?view=give",
        ),
        ...line(
          counts.remove,
          "access to remove",
          "accesses to remove",
          "/app/requests/access?view=remove",
          true,
        ),
      ]),
    hasPermissions(user, "employee:read") &&
      hasFeature(user, "employees.checklists") &&
      myTasks(id, user.userId).then((tasks) => {
        const overdue = tasks.filter((t) => isOverdue(t, now)).length;
        return line(
          tasks.length,
          "task for somebody who joins or leaves",
          "tasks for people who join or leave",
          "/app/employees/checklists",
          overdue > 0,
        ).map((l) => (overdue > 0 ? { ...l, text: `${l.text}, ${overdue} overdue` } : l));
      }),
    hasPermissions(user, "asset:manage") &&
      hasFeature(user, "assets.assignments") &&
      listAssets(id, { view: "leavers" }, now).then(({ total }) =>
        line(
          total,
          "piece of equipment is with somebody who left",
          "pieces of equipment are with people who left",
          "/app/assets?view=leavers",
          true,
        ),
      ),
    licences &&
      listLicences(id, {}, now).then((all) => [
        ...line(
          all.filter((l) => l.tooMany > 0).length,
          "licence is used more than you bought",
          "licences are used more than you bought",
          "/app/assets/licences?view=over",
          true,
        ),
        ...line(
          all.filter((l) => l.endsSoon).length,
          `licence ends within ${ENDING_SOON_DAYS} days`,
          `licences end within ${ENDING_SOON_DAYS} days`,
          "/app/assets/licences?view=ending",
        ),
      ]),
  ];
  const lines = (await Promise.all(parts.filter((p) => p !== false))).flat();
  return [...lines.filter((l) => l.urgent), ...lines.filter((l) => !l.urgent)];
}
