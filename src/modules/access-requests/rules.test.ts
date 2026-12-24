import { describe, expect, it } from "vitest";
import { ALL_SWITCHES, effectiveSwitches } from "@/modules/platform/features/catalogue";
import { approvalSteps, isOpen } from "./rules";

const all = effectiveSwitches(ALL_SWITCHES);
const policy = (managerApproval: boolean, ownerApproval: boolean) => ({
  requestable: true,
  managerApproval,
  ownerApproval,
});

describe("approvalSteps (US-210)", () => {
  it("asks the manager first, then the owner", () => {
    expect(approvalSteps(policy(true, true), all)).toEqual(["MANAGER", "OWNER"]);
    expect(approvalSteps(policy(false, true), all)).toEqual(["OWNER"]);
  });

  it("always needs a person: an administrator when nothing else applies", () => {
    expect(approvalSteps(policy(false, false), all)).toEqual(["ADMIN"]);
    const on = effectiveSwitches(["employees", "applications", "access_requests"]);
    expect(approvalSteps(policy(true, true), on)).toEqual(["ADMIN"]);
  });
});

describe("isOpen", () => {
  it("covers waiting and approved requests until access is given", () => {
    expect(isOpen({ status: "PENDING", provisioning: "NONE" })).toBe(true);
    expect(isOpen({ status: "APPROVED", provisioning: "TO_DO" })).toBe(true);
    expect(isOpen({ status: "APPROVED", provisioning: "PROVIDED" })).toBe(false);
    expect(isOpen({ status: "REJECTED", provisioning: "NONE" })).toBe(false);
  });
});
