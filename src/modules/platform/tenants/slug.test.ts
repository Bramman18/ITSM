import { describe, expect, it } from "vitest";
import { checkSlug, suggestSlug } from "./slug";

describe("suggestSlug", () => {
  it("turns a company name into a short code", () => {
    expect(suggestSlug("ABC Technologies Pvt. Ltd.")).toBe("abc-technologies-pvt-ltd");
    expect(suggestSlug("  Smith & Sons  ")).toBe("smith-and-sons");
    expect(suggestSlug("Café Müller")).toBe("cafe-muller");
  });

  it("never ends with a hyphen after trimming to the maximum length", () => {
    const slug = suggestSlug("a".repeat(39) + " b");
    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("checkSlug", () => {
  it("accepts valid short codes", () => {
    expect(checkSlug("abc")).toBeNull();
    expect(checkSlug("abc-technologies-2")).toBeNull();
  });

  it("rejects bad length, format and reserved words", () => {
    expect(checkSlug("ab")).toBe("length");
    expect(checkSlug("a".repeat(41))).toBe("length");
    expect(checkSlug("ABC")).toBe("format");
    expect(checkSlug("abc--def")).toBe("format");
    expect(checkSlug("-abc")).toBe("format");
    expect(checkSlug("abc_def")).toBe("format");
    expect(checkSlug("admin")).toBe("reserved");
  });
});
