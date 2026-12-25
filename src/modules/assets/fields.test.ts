import { describe, expect, it } from "vitest";
import { ASSET_FIELDS, AssetFields } from "./fields";
import { ASSET_STATUSES, canHandOver, describeAsset, keepsHolder, needsReason } from "./rules";

const parse = (values: Record<string, string>) =>
  AssetFields.safeParse({
    ...Object.fromEntries(ASSET_FIELDS.map((k) => [k, ""])),
    tag: "LT-1",
    category: "LAPTOP",
    ...values,
  });
const problem = (values: Record<string, string>) => {
  const r = parse(values);
  return r.success ? null : r.error.issues[0].path[0];
};

describe("asset fields (US-301, US-304)", () => {
  it("needs a tag and a category; everything else may be empty", () => {
    expect(parse({}).data).toMatchObject({ tag: "LT-1", serialNumber: null, purchaseCost: null });
    expect(problem({ tag: " " })).toBe("tag");
    expect(problem({ tag: "LT 1" })).toBe("tag");
    expect(problem({ category: "" })).toBe("category");
  });

  it("takes a cost only as a plain amount with a currency", () => {
    expect(parse({ purchaseCost: "1250.5", currency: "inr" }).data).toMatchObject({
      purchaseCost: "1250.5",
      currency: "INR",
    });
    for (const cost of ["1,250", "-5", "1.234", "1e3", "abc"])
      expect(problem({ purchaseCost: cost, currency: "EUR" })).toBe("purchaseCost");
    expect(problem({ purchaseCost: "10" })).toBe("currency");
    expect(problem({ purchaseCost: "10", currency: "EURO" })).toBe("currency");
    // The form fills in the last currency, which means nothing without a cost.
    expect(parse({ currency: "EUR" }).data?.currency).toBeNull();
  });

  it("checks the dates", () => {
    expect(problem({ purchaseDate: "2026-02-30" })).toBe("purchaseDate");
    expect(problem({ purchaseDate: "2026-02-01", warrantyEnd: "2026-01-31" })).toBe("warrantyEnd");
    expect(problem({ purchaseDate: "2026-02-01", warrantyEnd: "2029-02-01" })).toBeNull();
  });
});

describe("asset status (US-303)", () => {
  it("knows what each status allows", () => {
    expect(ASSET_STATUSES.filter(keepsHolder)).toEqual(["IN_USE", "IN_REPAIR"]);
    expect(ASSET_STATUSES.filter(canHandOver)).toEqual(["IN_STOCK", "IN_USE", "IN_REPAIR"]);
    expect(ASSET_STATUSES.filter(needsReason)).toEqual(["LOST", "RETIRED"]);
  });

  it("names equipment the way people know it", () => {
    expect(describeAsset({ category: "LAPTOP", manufacturer: "Dell", model: "5440" })).toBe(
      "Laptop Dell 5440",
    );
    expect(describeAsset({ category: "SERVER", manufacturer: null, model: null })).toBe("Server");
  });
});
