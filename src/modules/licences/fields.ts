import { z } from "zod";
import {
  optionalAmount,
  optionalCurrency,
  optionalDay,
  optionalText,
} from "@/modules/platform/fields";
import { LICENCE_TYPES, SEATS_MAX } from "./rules";

/** What each licence field may contain. Values arrive as text; empty optional ones are null. */
export const LicenceFields = z
  .object({
    applicationId: z.uuid("Choose an application."),
    name: z
      .string()
      .trim()
      .min(1, "Enter a name, such as the plan or edition.")
      .max(120, "Use at most 120 characters."),
    type: z.enum(LICENCE_TYPES, "Choose a type."),
    seats: z
      .string()
      .trim()
      .regex(/^\d*$/, "Enter a whole number, or leave it empty for no limit.")
      .transform((s) => (s === "" ? null : Number(s)))
      .refine(
        (n) => n === null || (n >= 1 && n <= SEATS_MAX),
        "Enter a number from 1 to 1,000,000, or leave it empty for no limit.",
      ),
    startDate: optionalDay,
    endDate: optionalDay,
    notes: optionalText(500),
    supplier: optionalText(120),
    orderNumber: optionalText(80),
    cost: optionalAmount,
    currency: optionalCurrency,
  })
  // A currency without an amount says nothing, so it is dropped rather than refused.
  .transform((v) => (v.cost === null ? { ...v, currency: null } : v))
  .refine((v) => v.cost === null || v.currency !== null, {
    path: ["currency"],
    message: "Enter the currency of the cost.",
  })
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, {
    path: ["endDate"],
    message: "The licence cannot end before it starts.",
  });

export type LicenceInput = z.output<typeof LicenceFields>;
export const LICENCE_FIELDS = [
  "applicationId",
  "name",
  "type",
  "seats",
  "startDate",
  "endDate",
  "notes",
  "supplier",
  "orderNumber",
  "cost",
  "currency",
] as const satisfies readonly (keyof LicenceInput)[];

/** Hidden and kept as they are while the option `assets.purchases` is off. */
export const COST_FIELDS = [
  "supplier",
  "orderNumber",
  "cost",
  "currency",
] as const satisfies readonly (keyof LicenceInput)[];
