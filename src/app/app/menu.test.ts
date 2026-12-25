import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL_SWITCHES, type SwitchKey } from "@/modules/platform/features/catalogue";
import { PERMISSIONS } from "@/modules/platform/rbac/catalogue";
import { activeHref, menuFor, type MenuUser } from "./menu";

const everything: MenuUser = {
  tenant: {},
  isPlatformAdmin: true,
  permissions: Object.keys(PERMISSIONS),
  features: new Set(ALL_SWITCHES),
};
const shown = (user: Partial<MenuUser>) =>
  menuFor({ ...everything, ...user }).map((g) => [g.label, g.items.map((i) => i.label)]);
const hrefs = ["/app", ...menuFor(everything).flatMap((g) => g.items.map((i) => i.href))];

describe("menu (US-124)", () => {
  it("shows every area to somebody who may do everything, and each page exists", () => {
    expect(shown({}).map(([label]) => label)).toEqual([
      "My work",
      "People",
      "Applications",
      "Equipment",
      "Settings",
      "Nexora owner",
    ]);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of hrefs)
      expect(existsSync(`src/app${href.split("?")[0]}/page.tsx`)).toBe(true);
  });

  it("shows an employee only what they can open", () => {
    expect(
      shown({
        isPlatformAdmin: false,
        permissions: ["application:read", "access_request:create"],
      }),
    ).toEqual([
      ["My work", ["My requests", "Notifications"]],
      ["Applications", ["All applications"]],
    ]);
  });

  it("shows the owner without an organisation only the tenants", () => {
    expect(shown({ tenant: null, permissions: [], features: new Set() })).toEqual([
      ["Nexora owner", ["Tenants"]],
    ]);
  });

  it("leaves out pages of options that are switched off", () => {
    const off: SwitchKey[] = ["assets.licences", "employees.checklists", "access_requests.reviews"];
    const labels = shown({ features: new Set(ALL_SWITCHES.filter((k) => !off.includes(k))) }).flat(
      2,
    );
    for (const l of ["Software licences", "Joining and leaving", "Access reviews"])
      expect(labels).not.toContain(l);
    expect(labels).toContain("All equipment");
  });

  it("marks the closest page, so Licences does not mark Equipment too", () => {
    expect(activeHref("/app", hrefs)).toBe("/app");
    expect(activeHref("/app/assets/123", hrefs)).toBe("/app/assets");
    expect(activeHref("/app/assets/licences/123", hrefs)).toBe("/app/assets/licences");
    expect(activeHref("/app/requests/access", hrefs)).toBe("/app/requests/access?view=current");
    expect(activeHref("/app/requests/123", hrefs)).toBe("/app/requests");
    expect(activeHref("/app/account/sessions", hrefs)).toBeNull();
    expect(activeHref("/app/assetsomething", hrefs)).toBeNull();
  });
});
