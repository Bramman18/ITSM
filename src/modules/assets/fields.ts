import { z } from "zod";
import {
  optionalAmount,
  optionalCurrency,
  optionalDay,
  optionalId,
  optionalText,
} from "@/modules/platform/fields";
import { ASSET_CATEGORIES } from "./rules";

/** What each asset field may contain. Every value arrives as text; empty optional ones are null. */

export const AssetFields = z
  .object({
    tag: z
      .string()
      .trim()
      .min(1, "Enter the asset tag.")
      .max(40, "Use at most 40 characters.")
      .regex(/^[\w\-./]+$/, "Use letters, numbers, - _ . or / only."),
    category: z.enum(ASSET_CATEGORIES, "Choose a category."),
    manufacturer: optionalText(80),
    model: optionalText(120),
    serialNumber: optionalText(80),
    departmentId: optionalId,
    locationId: optionalId,
    notes: optionalText(500),
    supplier: optionalText(120),
    orderNumber: optionalText(80),
    purchaseDate: optionalDay,
    purchaseCost: optionalAmount,
    currency: optionalCurrency,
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
