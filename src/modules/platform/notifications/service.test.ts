import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ withTenant: vi.fn() }));
const { isAppLink } = await import("./service");

describe("isAppLink", () => {
  it.each(["/app", "/app/people", "/app/people/3f0c-uuid", "/app/audit?action=user.%2A"])(
    "accepts %s",
    (link) => expect(isAppLink(link)).toBe(true),
  );
  it.each([
    "https://evil.example",
    "//evil.example/app",
    "/sign-in",
    "/app/../sign-in",
    "/apple",
    "javascript:alert(1)",
    "/app/people\\evil",
  ])("refuses %s", (link) => expect(isAppLink(link)).toBe(false));
});
