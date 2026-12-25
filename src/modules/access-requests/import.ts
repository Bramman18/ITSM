import "server-only";
import { randomUUID } from "node:crypto";
import { withTenant } from "@/server/db";
import { writeAudits, type Actor } from "@/modules/platform/audit/audit";
import { tenantSwitches } from "@/modules/platform/features/service";
import {
  parseDate,
  readTable,
  type DateFormat,
  type ImportReport,
  type Problem,
} from "@/modules/platform/import/csv";
import { ACCESS_COLUMNS } from "./import-columns";
import { TEXT_MAX } from "./rules";

/**
 * Recording the access people had before Nexora (US-218).
 *
 * Callers must have checked that the person is an access administrator. Nobody approved
 * this access in Nexora, so it is marked `preexisting` and has no approval steps. A
 * check and the import run the same code; all rows are saved or none.
 */

export const DEFAULT_REASON = "Access from before Nexora";
const CHUNK = 500;
const lower = (s: string) => s.trim().toLowerCase();

export async function importAccess(
  tenantId: string,
  file: { text: string; dateFormat: DateFormat },
  actor: Actor,
  { save }: { save: boolean },
  now = new Date(),
): Promise<ImportReport> {
  const problems: Problem[] = [];
  const notes: string[] = [];
  const report = (add: number, skipped: number, saved = false): ImportReport => ({
    saved,
    add,
    skipped,
    problems,
    notes,
  });
  const table = readTable(file.text, ACCESS_COLUMNS);
  if (!table.ok) {
    problems.push(...table.problems);
    return report(0, 0);
  }
  if (table.ignored.length > 0) notes.push(`Columns not used: ${table.ignored.join(", ")}.`);

  return withTenant(
    tenantId,
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
      if (!(await tenantSwitches(tx, tenantId)).has("access_requests.import")) {
        problems.push({
          row: null,
          column: null,
          message: "Importing access is not available in your organisation.",
        });
        return report(0, 0);
      }
      const employees = new Map(
        (
          await tx.employee.findMany({
            where: { tenantId },
            select: {
              id: true,
              employeeNumber: true,
              firstName: true,
              lastName: true,
              status: true,
              membership: { select: { userId: true } },
            },
          })
        ).map((e) => [lower(e.employeeNumber), e]),
      );
      const applications = new Map(
        (
          await tx.application.findMany({
            where: { tenantId },
            select: { id: true, name: true, status: true },
          })
        ).map((a) => [lower(a.name), a]),
      );
      const recorded = new Set(
        (
          await tx.accessRequest.findMany({
            where: {
              tenantId,
              OR: [{ status: "PENDING" }, { provisioning: { in: ["TO_DO", "PROVIDED"] } }],
            },
            select: { employeeId: true, applicationId: true },
          })
        ).map((r) => `${r.employeeId}|${r.applicationId}`),
      );

      const inFile = new Map<string, number>();
      const today = now.toISOString().slice(0, 10);
      let skipped = 0;
      let toRemove = 0;
      const rows = [];
      for (const { row, values } of table.rows) {
        const before = problems.length;
        const bad = (column: string, message: string) => problems.push({ row, column, message });
        const employee = employees.get(lower(values.employeeNumber));
        if (!values.employeeNumber) bad("Employee ID", "Enter the employee ID.");
        else if (!employee) bad("Employee ID", "There is no employee with this ID in Nexora.");
        const application = applications.get(lower(values.application));
        if (!values.application) bad("Application", "Enter the application.");
        else if (!application)
          bad(
            "Application",
            `“${values.application}” is not in the application catalogue. Add it, or correct the name.`,
          );
        const since = values.since ? parseDate(values.since, file.dateFormat) : null;
        if (values.since && !since)
          bad("Since", `“${values.since}” is not a date in the chosen format.`);
        else if (since && (since > today || since < "1900-01-01"))
          bad("Since", "Enter a date in the past.");
        if (values.note.length > TEXT_MAX) bad("Note", `Use at most ${TEXT_MAX} characters.`);
        if (!employee || !application) continue;

        const key = `${employee.id}|${application.id}`;
        if (inFile.has(key)) {
          bad("Application", `The same access is in row ${inFile.get(key)}.`);
          continue;
        }
        inFile.set(key, row);
        if (problems.length > before) continue;
        if (recorded.has(key)) {
          skipped++;
          continue;
        }
        if (employee.status === "EXITED" || application.status !== "ACTIVE") toRemove++;
        rows.push({ id: randomUUID(), employee, application, since, note: values.note });
      }

      if (skipped > 0)
        notes.push(
          `${skipped} ${skipped === 1 ? "row is" : "rows are"} already recorded, or requested, and will be left as they are.`,
        );
      if (toRemove > 0)
        notes.push(
          `${toRemove} will appear under “To remove”: the person has left, or the application is retired.`,
        );
      if (problems.length > 0 || !save || rows.length === 0) return report(rows.length, skipped);

      for (let i = 0; i < rows.length; i += CHUNK) {
        const part = rows.slice(i, i + CHUNK);
        await tx.accessRequest.createMany({
          data: part.map((r) => ({
            id: r.id,
            tenantId,
            employeeId: r.employee.id,
            applicationId: r.application.id,
            reason: r.note || DEFAULT_REASON,
            status: "APPROVED" as const,
            provisioning: "PROVIDED" as const,
            preexisting: true,
            providedAt: r.since ? new Date(`${r.since}T00:00:00Z`) : null,
            providedById: actor.actorUserId,
          })),
        });
        await writeAudits(
          part.map((r) => ({
            action: "access_request.recorded",
            tenantId,
            actorUserId: actor.actorUserId,
            entityType: "AccessRequest",
            entityId: r.id,
            metadata: {
              application: r.application.name,
              employee: `${r.employee.firstName} ${r.employee.lastName}`,
              ...(r.since ? { since: r.since } : {}),
              ...(r.note ? { note: r.note } : {}),
              // Recording one's own access is allowed, but must be easy to find.
              ...(r.employee.membership?.userId === actor.actorUserId ? { ownAccess: true } : {}),
            },
            ipAddress: actor.ipAddress,
          })),
          tx,
        );
      }
      return report(rows.length, skipped, true);
    },
    { timeout: 30_000 },
  );
}
