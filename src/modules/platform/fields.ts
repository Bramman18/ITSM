import { z } from "zod";
import { isRealDay } from "./dates";

/** Form fields several modules share. Values arrive as text; empty optional ones are null. */

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((s) => (s === "" ? null : s));

export const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]);

export const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.")
  .refine(isRealDay, "Enter a real date.")
  .refine((s) => s >= "1980-01-01" && s <= "2100-12-31", "Enter a date between 1980 and 2100.");
export const optionalDay = z.union([z.literal("").transform(() => null), Day]);

export const optionalAmount = z
  .string()
  .trim()
  .regex(/^(\d{1,10}(\.\d{1,2})?)?$/, "Enter an amount such as 1250 or 1250.50.")
  .transform((s) => (s === "" ? null : s));

export const optionalCurrency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z]{3})?$/, "Use the three-letter code, such as USD, EUR or INR.")
  .transform((s) => (s === "" ? null : s));
