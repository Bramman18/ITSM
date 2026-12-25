import "server-only";
import { randomUUID } from "node:crypto";
import { withTenant } from "@/server/db";
import { writeAudits, type Actor, type AuditInput } from "@/modules/platform/audit/audit";
import { tenantSwitches } from "@/modules/platform/features/service";
import {
  normalise,
  parseDate,
  readTable,
  type DateFormat,
  type ImportReport,
  type Problem,
} from "@/modules/platform/import/csv";
import { createdByImport, importPlaces } from "@/modules/platform/import/places";
import { EmployeeFields } from "./fields";
import { EMPLOYEE_COLUMNS, type EmployeeColumn } from "./import-columns";
import type { EmployeeInput, EmployeeStatus, EmploymentType } from "./service";

/**
 * Adding many employees from a CSV file (US-217).
 *
 * Callers must have checked `employee:manage`, and `organisation:manage` before setting
 * `createMissing`. A check and the import run the same code under the tenant lock, so
 * the import never saves something the check would refuse. All rows are saved or none;
 * employees who already exist are never changed. The rules are those of
 * `createEmployee`, applied to all rows at once.
 */

export interface EmployeeImport {
  text: string;
  dateFormat: DateFormat;
  /** Add departments and locations that do not exist yet. */
  createMissing: boolean;
}

const TYPES: Record<string, EmploymentType> = {
  "": "FULL_TIME",
  fulltime: "FULL_TIME",
  parttime: "PART_TIME",
  contractor: "CONTRACTOR",
  intern: "INTERN",
};
const STATUSES: Record<string, EmployeeStatus> = {
  "": "ACTIVE",
  active: "ACTIVE",
  onleave: "ON_LEAVE",
  left: "EXITED",
  exited: "EXITED",
};

const LABEL = Object.fromEntries(EMPLOYEE_COLUMNS.map((c) => [c.key, c.label])) as Record<
  EmployeeColumn,
  string
>;
const CHUNK = 500;
const lower = (s: string) => s.trim().toLowerCase();

interface Draft {
  id: string;
  row: number;
  /** Lower-case employee ID of the manager, when they are in this file too. */
  managerInFile: string | null;
  input: EmployeeInput;
}

export async function importEmployees(
  tenantId: string,
  file: EmployeeImport,
  actor: Actor,
  { save }: { save: boolean },
): Promise<ImportReport> {
  const problems: Problem[] = [];
  const notes: string[] = [];
  const report = (add: number, skipped: number, saved = false): ImportReport => ({
    saved,
    add,
    skipped,
    problems: problems.sort((a, b) => (a.row ?? 0) - (b.row ?? 0)),
    notes,
  });
  const table = readTable(file.text, EMPLOYEE_COLUMNS);
  if (!table.ok) {
    problems.push(...table.problems);
    return report(0, 0);
  }
  if (table.ignored.length > 0) notes.push(`Columns not used: ${table.ignored.join(", ")}.`);

  return withTenant(
    tenantId,
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
      const on = await tenantSwitches(tx, tenantId);
      const org = await tx.organisation.findFirst({
        where: { tenantId },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (!on.has("employees.import") || !org) {
        problems.push({
          row: null,
          column: null,
          message: "Importing employees is not available in your organisation.",
        });
        return report(0, 0);
      }
      const reportingLines = on.has("employees.reporting_lines");

      const existing = new Map<string, { id: string; status: EmployeeStatus }>();
      const emails = new Set<string>();
      for (const e of await tx.employee.findMany({
        where: { tenantId },
        select: { id: true, employeeNumber: true, workEmail: true, status: true },
      })) {
        existing.set(lower(e.employeeNumber), e);
        if (e.workEmail) emails.add(e.workEmail);
      }
      const base = { tenantId, organisationId: org.id };
      const places = await importPlaces(tx, base, file.createMissing);

      // ── Every row by itself ──
      const firstRow = new Map<string, number>();
      const drafts = new Map<string, Draft>();
      const managers = new Map<string, string>();
      let skipped = 0;
      for (const { row, values } of table.rows) {
        const bad = (column: EmployeeColumn, message: string) => {
          problems.push({ row, column: LABEL[column], message });
          return null;
        };
        const number = lower(values.employeeNumber);
        if (number && firstRow.has(number)) {
          bad("employeeNumber", `The same employee ID is in row ${firstRow.get(number)}.`);
          continue;
        }
        if (number) firstRow.set(number, row);
        if (existing.has(number)) {
          skipped++;
          continue;
        }

        const before = problems.length;
        const type = TYPES[normalise(values.employmentType)];
        if (!type) bad("employmentType", "Use Full-time, Part-time, Contractor or Intern.");
        const status = STATUSES[normalise(values.status)];
        if (!status) bad("status", "Use Active, On leave or Left.");
        const date = (column: "startDate" | "exitDate") =>
          values[column] === ""
            ? ""
            : (parseDate(values[column], file.dateFormat) ??
              bad(column, `“${values[column]}” is not a date in the chosen format.`));
        const startDate = date("startDate");
        const exitDate = date("exitDate");

        const parsed = EmployeeFields.safeParse({
          employeeNumber: values.employeeNumber,
          firstName: values.firstName,
          lastName: values.lastName,
          workEmail: values.workEmail,
          jobTitle: values.jobTitle,
          employmentType: type ?? "FULL_TIME",
          status: status ?? "ACTIVE",
          // Dates already reported above are replaced, so they are not reported twice.
          startDate: startDate ?? "2000-01-01",
          exitDate: exitDate ?? "",
          departmentId: "",
          locationId: "",
          managerId: "",
        });
        if (!parsed.success)
          for (const issue of parsed.error.issues)
            bad(
              issue.path[0] as EmployeeColumn,
              issue.code === "too_big" ? "This is too long." : issue.message,
            );
        const input: EmployeeInput | null = parsed.success ? parsed.data : null;

        if (input && status && startDate !== null && exitDate !== null) {
          if (status === "EXITED" && !exitDate)
            bad("exitDate", "Enter the exit date of someone who has left.");
          if (status !== "EXITED" && exitDate)
            bad("exitDate", "Only employees who have left have an exit date.");
          if (exitDate && startDate && exitDate < startDate)
            bad("exitDate", "The exit date cannot be before the start date.");
        }
        if (input?.workEmail) {
          input.workEmail = input.workEmail.toLowerCase();
          if (emails.has(input.workEmail))
            bad("workEmail", "Another employee, in Nexora or in this file, has this email.");
          emails.add(input.workEmail);
        }

        const departmentId = places.find("Department", values.department, (m) =>
          bad("department", m),
        );
        const locationId = places.find("Location", values.location, (m) => bad("location", m));
        if (reportingLines && values.manager) managers.set(number, lower(values.manager));

        if (input)
          drafts.set(number, {
            id: randomUUID(),
            row,
            managerInFile: null,
            input: { ...input, departmentId, locationId },
          });
        // A row with problems stays known, so its reports are not reported as well.
        if (problems.length > before && !input) managers.delete(number);
      }

      // ── Managers, who may come later in the file ──
      for (const [number, managerNumber] of managers) {
        const draft = drafts.get(number)!;
        const bad = (message: string) =>
          problems.push({ row: draft.row, column: LABEL.manager, message });
        const known = existing.get(managerNumber);
        const inFile = drafts.get(managerNumber);
        if (managerNumber === number) bad("An employee cannot be their own manager.");
        else if (!known && !inFile) {
          if (!firstRow.has(managerNumber))
            bad("There is no employee with this ID in Nexora or in this file.");
        } else if (
          (known?.status ?? inFile?.input.status) === "EXITED" &&
          draft.input.status !== "EXITED"
        )
          bad("That person has left; choose a current employee.");
        else {
          draft.input.managerId = known?.id ?? inFile!.id;
          draft.managerInFile = known ? null : managerNumber;
        }
      }
      if (!reportingLines && table.rows.some((r) => r.values.manager))
        notes.push("Managers are not used: your organisation does not have reporting lines.");

      // ── Managers first, so every row can point to an existing one; loops never end ──
      const ordered: Draft[] = [];
      const state = new Map<string, "open" | "done">();
      for (const start of drafts.keys()) {
        const path: string[] = [];
        let at: string | null = start;
        while (at && !state.has(at)) {
          state.set(at, "open");
          path.push(at);
          at = drafts.get(at)!.managerInFile;
        }
        if (at && state.get(at) === "open")
          for (const n of path.slice(path.indexOf(at)))
            problems.push({
              row: drafts.get(n)!.row,
              column: LABEL.manager,
              message: "These managers form a loop: each reports to the next.",
            });
        for (const n of path.reverse()) {
          state.set(n, "done");
          ordered.push(drafts.get(n)!);
        }
      }

      if (skipped > 0)
        notes.push(
          `${skipped} ${skipped === 1 ? "employee is" : "employees are"} already in Nexora and will not be changed.`,
        );
      notes.push(...places.notes());
      if (problems.length > 0 || !save || ordered.length === 0)
        return report(ordered.length, skipped);

      // ── Saving ──
      const events: AuditInput[] = await places.save(actor);
      for (let i = 0; i < ordered.length; i += CHUNK)
        await tx.employee.createMany({
          data: ordered.slice(i, i + CHUNK).map(({ id, input }) => ({
            ...base,
            id,
            ...input,
            startDate: new Date(`${input.startDate}T00:00:00Z`),
            exitDate: input.exitDate ? new Date(`${input.exitDate}T00:00:00Z`) : null,
          })),
        });
      for (const d of ordered)
        events.push(createdByImport(tenantId, actor, "Employee", d.id, d.input));
      for (let i = 0; i < events.length; i += CHUNK)
        await writeAudits(events.slice(i, i + CHUNK), tx);
      return report(ordered.length, skipped, true);
    },
    { timeout: 30_000 },
  );
}
