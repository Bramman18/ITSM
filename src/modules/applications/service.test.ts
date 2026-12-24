import { describe, expect, it } from "vitest";
import { isWebAddress } from "./service";

describe("application web addresses (US-206)", () => {
  it.each(["https://example.com", "http://intranet/app", "HTTPS://example.com/a?b=c"])(
    "accepts %s",
    (url) => expect(isWebAddress(url)).toBe(true),
  );
  it.each([
    "javascript:alert(1)",
    "data:text/html,x",
    "//example.com",
    "example.com",
    "ftp://example.com",
    "https://",
    " https://example.com",
  ])("refuses %s", (url) => expect(isWebAddress(url)).toBe(false));
});
