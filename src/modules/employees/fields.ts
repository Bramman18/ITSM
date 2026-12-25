import { z } from "zod";
import { isRealDay } from "@/modules/platform/dates";
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES } from "./service";

/** What each employee field may contain; shared by the form and the import. */

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((s) => (s === "" ? null : s));
const optionalId = z.union([z.literal("").transform(() => null), z.uuid()]);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.")
  .refine(isRealDay, "Enter a real date.")
  .refine((s) => s >= "1900-01-01" && s <= "2100-12-31", "Enter a date between 1900 and 2100.");

export const EmployeeFields = z.object({
  employeeNumber: z
    .string()
    .trim()
    .min(1, "Enter the employee ID.")
    .max(40, "Use at most 40 characters.")
    .regex(/^[\w\-./]+$/, "Use letters, numbers, - _ . or / only."),
  firstName: z.string().trim().min(1, "Enter the first name.").max(80),
  lastName: z.string().trim().min(1, "Enter the last name.").max(80),
  workEmail: z.union([
    z.literal("").transform(() => null),
    z.email("Enter a valid email address.").max(254),
  ]),
  jobTitle: optional(120),
  employmentType: z.enum(EMPLOYMENT_TYPES, "Choose an employment type."),
  status: z.enum(EMPLOYEE_STATUSES, "Choose a status."),
  startDate: date,
  exitDate: z.union([z.literal("").transform(() => null), date]),
  departmentId: optionalId,
  locationId: optionalId,
  managerId: optionalId,
});
