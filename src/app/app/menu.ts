import type { SwitchKey } from "@/modules/platform/features/catalogue";
import { PAGE_ACCESS, type Access } from "@/modules/platform/rbac/access";

/**
 * The menu and the tiles on the home page (US-124): every area with its pages.
 *
 * A page is offered when its rule in `PAGE_ACCESS` lets this person open it and the
 * organisation has the option it belongs to. The pages check access themselves.
 */

export type MenuIcon = "work" | "people" | "apps" | "laptop" | "settings" | "building";

export interface MenuItem {
  href: string;
  label: string;
}
export interface MenuGroup {
  label: string;
  icon: MenuIcon;
  items: MenuItem[];
}

type Entry = MenuItem & {
  page: keyof typeof PAGE_ACCESS;
  /** For pages of an option; features themselves already decide the permissions. */
  option?: SwitchKey;
};
const page = (route: Entry["page"], label: string, more: Partial<Entry> = {}): Entry => ({
  page: route,
  href: route,
  label,
  ...more,
});

const GROUPS: { label: string; icon: MenuIcon; items: Entry[] }[] = [
  {
    label: "My work",
    icon: "work",
    items: [
      page("/app/requests", "My requests"),
      page("/app/requests/approvals", "Requests to approve"),
      page("/app/notifications", "Notifications"),
    ],
  },
  {
    label: "People",
    icon: "people",
    items: [
      page("/app/employees", "Employees"),
      page("/app/employees/checklists", "Joining and leaving", { option: "employees.checklists" }),
    ],
  },
  {
    label: "Applications",
    icon: "apps",
    items: [
      page("/app/applications", "All applications"),
      page("/app/requests/access", "Who has access", {
        href: "/app/requests/access?view=current",
      }),
      page("/app/requests/reviews", "Access reviews", { option: "access_requests.reviews" }),
    ],
  },
  {
    label: "Equipment",
    icon: "laptop",
    items: [
      page("/app/assets", "All equipment"),
      page("/app/assets/licences", "Software licences", { option: "assets.licences" }),
    ],
  },
  {
    label: "Settings",
    icon: "settings",
    items: [
      page("/app/organisation", "Organisation"),
      page("/app/people", "Users and roles"),
      page("/app/audit", "Audit log"),
    ],
  },
  {
    label: "Nexora owner",
    icon: "building",
    items: [page("/app/platform/tenants", "Tenants")],
  },
];

export interface MenuUser {
  tenant: object | null;
  isPlatformAdmin: boolean;
  permissions: readonly string[];
  features: ReadonlySet<SwitchKey>;
}

function mayOpen(user: MenuUser, access: Access): boolean {
  switch (access.kind) {
    case "platform_admin":
      return user.isPlatformAdmin;
    case "tenant":
      return user.tenant !== null && access.permissions.every((p) => user.permissions.includes(p));
    default:
      return true;
  }
}

/** What this person can use; areas without any page are left out. */
export function menuFor(user: MenuUser): MenuGroup[] {
  return GROUPS.map((g) => ({
    ...g,
    items: g.items
      .filter(
        (i) => mayOpen(user, PAGE_ACCESS[i.page]) && (!i.option || user.features.has(i.option)),
      )
      .map(({ href, label }) => ({ href, label })),
  })).filter((g) => g.items.length > 0);
}

/** The menu item the current page belongs to: the one with the longest matching address. */
export function activeHref(pathname: string, hrefs: readonly string[]): string | null {
  let best: string | null = null;
  let length = 0;
  for (const href of hrefs) {
    const path = href.split("?")[0];
    // Home is the start of every address, so it only matches itself.
    const matches = pathname === path || (path !== "/app" && pathname.startsWith(`${path}/`));
    if (matches && path.length > length) {
      best = href;
      length = path.length;
    }
  }
  return best;
}
