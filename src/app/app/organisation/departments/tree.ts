import type { DepartmentRow } from "@/modules/platform/organisation/service";

/**
 * Choices for "Part of": every department, indented by depth, leaving out the
 * department being edited and its whole subtree (those would make a loop).
 * `rows` must be in tree order, as listDepartments returns them.
 */
export function parentOptions(rows: DepartmentRow[], excludeId?: string) {
  const out: { value: string; label: string }[] = [];
  let skipBelow: number | null = null;
  for (const r of rows) {
    if (skipBelow !== null) {
      if (r.depth > skipBelow) continue;
      skipBelow = null;
    }
    if (r.id === excludeId) {
      skipBelow = r.depth;
      continue;
    }
    out.push({ value: r.id, label: `${" ".repeat(r.depth)}${r.name}` });
  }
  return out;
}
