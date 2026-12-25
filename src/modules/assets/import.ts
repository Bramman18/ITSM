import "server-only";
import { randomUUID } from "node:crypto";
import { withTenant } from "@/server/db";
import { writeAudits, type Actor, type AuditInput } from "@/modules/platform/audit/audit";
import { addDays, fromDay, toDay } from "@/modules/platform/dates";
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
import { AssetFields, PURCHASE_FIELDS, type AssetInput } from "./fields";
import { ASSET_COLUMNS, type AssetColumn } from "./import-columns";
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  keepsHolder,
  type AssetCategory,
  type AssetStatus,
} from "./rules";
import { toData } from "./service";

/**
 * Adding existing equipment from a CSV file, with who has it (US-306).
 *
 * Callers must have checked `asset:manage`, and `organisation:manage` before setting
 * `createMissing`. As with employees, a check and the import run the same code under the
 * tenant lock, all rows are saved or none, and assets that exist are never changed.
 *
 * The file describes how things are, so two rules for new hand-overs do not apply:
 * equipment may be with somebody who has left, and lost or retired needs no reason.
 */

export interface AssetImport {
  text: string;
  dateFormat: DateFormat;
  /** Add departments and locations that do not exist yet. */
  createMissing: boolean;
}

/** Names as `normalise` leaves them: the ones on screen, then what other lists use. */
const byLabel = <K extends string>(labels: Record<K, string>) =>
  Object.fromEntries(Object.entries(labels).map(([k, l]) => [normalise(l as string), k as K]));
const CATEGORIES: Record<string, AssetCategory> = {
  ...byLabel(CATEGORY_LABELS),
  notebook: "LAPTOP",
  desktop: "DESKTOP",
  pc: "DESKTOP",
  display: "MONITOR",
  mobile: "PHONE",
  mobilephone: "PHONE",
  smartphone: "PHONE",
  network: "NETWORK",
  router: "NETWORK",
  switch: "NETWORK",
  firewall: "NETWORK",
};
const STATUSES: Record<string, AssetStatus> = {
  ...byLabel(STATUS_LABELS),
  stock: "IN_STOCK",
  available: "IN_STOCK",
  spare: "IN_STOCK",
  assigned: "IN_USE",
  active: "IN_USE",
  repair: "IN_REPAIR",
  lost: "LOST",
  stolen: "LOST",
  disposed: "RETIRED",
  scrapped: "RETIRED",
};

const LABEL = Object.fromEntries(ASSET_COLUMNS.map((c) => [c.key, c.label])) as Record<
  AssetColumn,
  string
>;
const CHUNK = 500;
const lower = (s: string) => s.trim().toLowerCase();

/**
 * Removes the separators from "1,250.00" and "1,25,000". Only with a full last group of
 * three, so "12,50" stays as it is and is reported instead of read as 1250.
 */
const plainAmount = (s: string) =>
  /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d{1,2})?$/.test(s) ? s.replaceAll(",", "") : s;

interface Draft {
  id: string;
  input: AssetInput;
  status: AssetStatus;
  holder: { id: string; since: string } | null;
}

export async function importAssets(
  tenantId: string,
  file: AssetImport,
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
  const table = readTable(file.text, ASSET_COLUMNS);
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
      if (!on.has("assets.import") || !org) {
        problems.push({
          row: null,
          column: null,
          message: "Importing equipment is not available in your organisation.",
        });
        return report(0, 0);
      }
      const people = on.has("assets.assignments");
      const purchases = on.has("assets.purchases");
      const base = { tenantId, organisationId: org.id };
      const places = await importPlaces(tx, base, file.createMissing);

      const tags = new Set<string>();
      const serials = new Set<string>();
      for (const a of await tx.asset.findMany({
        where: { tenantId },
        select: { tag: true, serialNumber: true },
      })) {
        tags.add(lower(a.tag));
        if (a.serialNumber) serials.add(lower(a.serialNumber));
      }
      const byNumber = new Map<string, { id: string; left: boolean }>();
      const byEmail = new Map<string, { id: string; left: boolean }>();
      if (people)
        for (const e of await tx.employee.findMany({
          where: { tenantId },
          select: { id: true, employeeNumber: true, workEmail: true, status: true },
        })) {
          const found = { id: e.id, left: e.status === "EXITED" };
          byNumber.set(lower(e.employeeNumber), found);
          if (e.workEmail) byEmail.set(lower(e.workEmail), found);
        }

      const today = toDay(now);
      // Dates are in UTC here, so east of it "today" may already be tomorrow.
      const latest = toDay(addDays(now, 1));
      const firstRow = new Map<string, number>();
      const drafts: Draft[] = [];
      let skipped = 0;
      let undated = 0;
      let withLeavers = 0;
      for (const { row, values } of table.rows) {
        const bad = (column: AssetColumn, message: string) => {
          problems.push({ row, column: LABEL[column], message });
          return null;
        };
        const tag = lower(values.tag);
        if (tag && firstRow.has(tag)) {
          bad("tag", `The same asset tag is in row ${firstRow.get(tag)}.`);
          continue;
        }
        if (tag) firstRow.set(tag, row);
        if (tags.has(tag)) {
          skipped++;
          continue;
        }

        const category = CATEGORIES[normalise(values.category)];
        if (!category) bad("category", `Use one of: ${Object.values(CATEGORY_LABELS).join(", ")}.`);
        const given = values.status
          ? STATUSES[normalise(values.status)]
          : values.employee
            ? "IN_USE"
            : "IN_STOCK";
        if (!given) bad("status", `Use one of: ${Object.values(STATUS_LABELS).join(", ")}.`);

        const date = (column: "since" | "purchaseDate" | "warrantyEnd") =>
          values[column] === ""
            ? ""
            : (parseDate(values[column], file.dateFormat) ??
              bad(column, `“${values[column]}” is not a date in the chosen format.`) ??
              "");
        const purchase = (column: "supplier" | "orderNumber" | "currency") =>
          purchases ? values[column] : "";
        const parsed = AssetFields.safeParse({
          tag: values.tag,
          // Already reported above when it is unknown.
          category: category ?? "OTHER",
          manufacturer: values.manufacturer,
          model: values.model,
          serialNumber: values.serialNumber,
          departmentId: "",
          locationId: "",
          notes: values.notes,
          supplier: purchase("supplier"),
          orderNumber: purchase("orderNumber"),
          currency: purchase("currency"),
          purchaseCost: purchases ? plainAmount(values.purchaseCost) : "",
          purchaseDate: purchases ? date("purchaseDate") : "",
          warrantyEnd: purchases ? date("warrantyEnd") : "",
        });
        const told = new Set<PropertyKey>();
        for (const issue of parsed.error?.issues ?? []) {
          // One message per cell is enough: an empty tag breaks two rules.
          if (!told.has(issue.path[0])) bad(issue.path[0] as AssetColumn, issue.message);
          told.add(issue.path[0]);
        }
        const serial = lower(values.serialNumber);
        if (serial) {
          if (serials.has(serial))
            bad("serialNumber", "Another asset, in Nexora or in this file, has this number.");
          serials.add(serial);
        }
        const departmentId = places.find("Department", values.department, (m) =>
          bad("department", m),
        );
        const locationId = places.find("Location", values.location, (m) => bad("location", m));

        let holder: Draft["holder"] = null;
        if (people && values.employee) {
          const found = byNumber.get(lower(values.employee)) ?? byEmail.get(lower(values.employee));
          const since = date("since");
          if (!found)
            bad("employee", `No employee in Nexora has the ID or work email “${values.employee}”.`);
          else if (given && !keepsHolder(given))
            bad("status", "Equipment that an employee has must be “In use” or “In repair”.");
          else if (since && since > latest) bad("since", "Choose today or an earlier day.");
          else if (since && since < "1980-01-01") bad("since", "Enter a date after 1980.");
          else {
            holder = { id: found.id, since: since || today };
            if (!values.since) undated++;
            if (found.left) withLeavers++;
          }
        } else if (people && values.since) bad("since", "Enter who received it as well.");

        if (parsed.success && given)
          drafts.push({
            id: randomUUID(),
            input: { ...parsed.data, departmentId, locationId },
            status: given,
            holder,
          });
      }

      const count = (n: number) => (n === 1 ? "1 asset" : `${n} assets`);
      if (skipped > 0)
        notes.push(
          `${count(skipped)} ${skipped === 1 ? "is" : "are"} already in Nexora and will not be changed.`,
        );
      if (undated > 0)
        notes.push(
          `${count(undated)} without “${LABEL.since}” will be recorded as received today.`,
        );
      if (withLeavers > 0)
        notes.push(`${count(withLeavers)} will be recorded with somebody who has left.`);
      if (!people && table.rows.some((r) => r.values.employee))
        notes.push("Employees are not used: your organisation does not record who has equipment.");
      if (!purchases && table.rows.some((r) => PURCHASE_FIELDS.some((k) => r.values[k])))
        notes.push("Purchase and warranty are not used: your organisation does not record them.");
      notes.push(...places.notes());
      if (problems.length > 0 || !save || drafts.length === 0)
        return report(drafts.length, skipped);

      const events: AuditInput[] = await places.save(actor);
      for (const d of drafts)
        events.push(
          createdByImport(tenantId, actor, "Asset", d.id, {
            ...d.input,
            status: d.status,
            ...(d.holder ? { holderId: d.holder.id } : {}),
          }),
        );
      for (let i = 0; i < drafts.length; i += CHUNK) {
        const part = drafts.slice(i, i + CHUNK);
        await tx.asset.createMany({
          data: part.map((d) => ({ ...base, id: d.id, status: d.status, ...toData(d.input) })),
        });
        await tx.assetAssignment.createMany({
          data: part.flatMap((d) =>
            d.holder
              ? [
                  {
                    tenantId,
                    assetId: d.id,
                    employeeId: d.holder.id,
                    fromDate: fromDay(d.holder.since),
                    handedOverById: actor.actorUserId,
                  },
                ]
              : [],
          ),
        });
      }
      for (let i = 0; i < events.length; i += CHUNK)
        await writeAudits(events.slice(i, i + CHUNK), tx);
      return report(drafts.length, skipped, true);
    },
    { timeout: 30_000 },
  );
}
