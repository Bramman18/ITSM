import { z } from "zod";
import { isRealDay } from "@/modules/platform/dates";
import { ASSET_CATEGORIES } from "./rules";

/** What each asset field may contain. Every value arrives as text; empty optional ones are null. */

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((s) => (s === "" ? null : s));
const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]);

export const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.")
  .refine(isRealDay, "Enter a real date.")
  .refine((s) => s >= "1980-01-01" && s <= "2100-12-31", "Enter a date between 1980 and 2100.");
const optionalDay = z.union([z.literal("").transform(() => null), Day]);

export const AssetFields = z
  .object({
    tag: z
      .string()
      .trim()
      .min(1, "Enter the asset tag.")
      .max(40, "Use at most 40 characters.")
      .regex(/^[\w\-./]+$/, "Use letters, numbers, - _ . or / only."),
    category: z.enum(ASSET_CATEGORIES, "Choose a category."),
    manufacturer: optional(80),
    model: optional(120),
    serialNumber: optional(80),
    departmentId: optionalId,
    locationId: optionalId,
    notes: optional(500),
    supplier: optional(120),
    orderNumber: optional(80),
    purchaseDate: optionalDay,
    purchaseCost: z
      .string()
      .trim()
      .regex(/^(\d{1,10}(\.\d{1,2})?)?$/, "Enter an amount such as 1250 or 1250.50.")
      .transform((s) => (s === "" ? null : s)),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^([A-Z]{3})?$/, "Use the three-letter code, such as USD, EUR or INR.")
      .transform((s) => (s === "" ? null : s)),
    warrantyEnd: optionalDay,
  })
  // A currency without an amount says nothing, so it is dropped rather than refused.
  .transform((v) => (v.purchaseCost === null ? { ...v, currency: null } : v))
  .refine((v) => v.purchaseCost === null || v.currency !== null, {
    path: ["currency"],
    message: "Enter the currency of the cost.",
  })
  .refine((v) => !v.purchaseDate || !v.warrantyEnd || v.warrantyEnd >= v.purchaseDate, {
    path: ["warrantyEnd"],
    message: "The warranty cannot end before the purchase.",
  });

export type AssetInput = z.output<typeof AssetFields>;
export const ASSET_FIELDS = [
  "tag",
  "category",
  "manufacturer",
  "model",
  "serialNumber",
  "departmentId",
  "locationId",
  "notes",
  "supplier",
  "orderNumber",
  "purchaseDate",
  "purchaseCost",
  "currency",
  "warrantyEnd",
] as const satisfies readonly (keyof AssetInput)[];

/** Hidden and kept as they are while the option `assets.purchases` is off. */
export const PURCHASE_FIELDS = [
  "supplier",
  "orderNumber",
  "purchaseDate",
  "purchaseCost",
  "currency",
  "warrantyEnd",
] as const satisfies readonly (keyof AssetInput)[];
