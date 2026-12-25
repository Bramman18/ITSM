/**
 * Reading CSV files for imports (US-217, US-218). Pure code without dependencies.
 * Handles quotes, line breaks inside quotes, and the separators spreadsheets use.
 */

export const IMPORT_MAX_ROWS = 2000;
/** Below the 1 MB that a server action accepts, with room for the other fields. */
export const IMPORT_MAX_BYTES = 800_000;

/** Something to correct. `row` is the row number a spreadsheet shows. */
export interface Problem {
  row: number | null;
  column: string | null;
  message: string;
}

export interface Column<K extends string> {
  key: K;
  /** The heading in the example file and in messages. */
  label: string;
  required?: boolean;
  /** Other headings that mean the same. */
  aliases?: readonly string[];
}

const SEPARATORS = [",", ";", "\t"] as const;

/** The separator that occurs most often in the first line, outside quotes. */
function separatorOf(text: string): string {
  const counts = new Map<string, number>(SEPARATORS.map((s) => [s, 0]));
  let quoted = false;
  for (const c of text.trimStart()) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "\n" || c === "\r")) break;
    else if (!quoted && counts.has(c)) counts.set(c, counts.get(c)! + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0];
}

/** Every row as its cells, or null when a quote is never closed. */
export function parseCsv(input: string): string[][] | null {
  // A byte order mark, and characters the database cannot store.
  const text = input.replace(/^\uFEFF/, "").replaceAll("\0", "");
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    rows.push([...row, cell]);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  if (quoted) return null;
  if (cell !== "" || row.length > 0) endRow();
  return rows;
}

/** "Employee ID", "employee_id" and "EmployeeID" are the same heading. */
export const normalise = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export type TableRow<K extends string> = { row: number; values: Record<K, string> };
export type Table<K extends string> =
  { ok: true; rows: TableRow<K>[]; ignored: string[] } | { ok: false; problems: Problem[] };

/** Match the headings to the columns we know and return the rows, without empty ones. */
export function readTable<K extends string>(text: string, columns: readonly Column<K>[]): Table<K> {
  const fail = (...messages: string[]): Table<K> => ({
    ok: false,
    problems: messages.map((message) => ({ row: null, column: null, message })),
  });
  const cells = parseCsv(text);
  if (!cells) return fail('A quotation mark (") is opened but never closed.');
  const isEmpty = (r: string[]) => r.every((c) => c.trim() === "");
  const at = cells.findIndex((r) => !isEmpty(r));
  if (at < 0) return fail("The file is empty.");

  const position = new Map<K, number>();
  const ignored: string[] = [];
  const twice: string[] = [];
  cells[at].forEach((heading, i) => {
    const name = normalise(heading);
    if (!name) return;
    const column = columns.find((c) =>
      [c.label, ...(c.aliases ?? [])].map(normalise).includes(name),
    );
    if (!column) ignored.push(heading.trim());
    else if (position.has(column.key)) twice.push(column.label);
    else position.set(column.key, i);
  });
  const missing = columns.filter((c) => c.required && !position.has(c.key)).map((c) => c.label);
  if (missing.length + twice.length > 0)
    return fail(
      ...missing.map((l) => `The column “${l}” is missing. The first row must hold the headings.`),
      ...twice.map((l) => `The column “${l}” is there twice.`),
    );

  const rows = cells.flatMap((r, i): TableRow<K>[] => {
    if (i <= at || isEmpty(r)) return [];
    const values = Object.fromEntries(
      columns.map((c) => [c.key, (r[position.get(c.key) ?? -1] ?? "").trim()]),
    ) as Record<K, string>;
    return [{ row: i + 1, values }];
  });
  if (rows.length === 0) return fail("There are headings but no rows below them.");
  if (rows.length > IMPORT_MAX_ROWS)
    return fail(
      `The file has ${rows.length} rows. Import at most ${IMPORT_MAX_ROWS} at a time; split the file.`,
    );
  return { ok: true, rows, ignored };
}

export const DATE_FORMATS = {
  iso: "2024-01-31 (year-month-day)",
  dmy: "31/01/2024 (day/month/year)",
  mdy: "01/31/2024 (month/day/year)",
} as const;
export type DateFormat = keyof typeof DATE_FORMATS;

/**
 * A date as `YYYY-MM-DD`, or null when it is not a real date in this format. Dates with
 * the year first are unmistakable, so they are always accepted.
 */
export function parseDate(value: string, format: DateFormat): string | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  let parts: [string, string, string];
  if (iso) parts = [iso[1], iso[2], iso[3]];
  else if (local && format === "dmy") parts = [local[3], local[2], local[1]];
  else if (local && format === "mdy") parts = [local[3], local[1], local[2]];
  else return null;
  const day = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
  const date = new Date(`${day}T00:00:00Z`);
  // 31 February would become 2 March.
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day ? day : null;
}

/** An example file: the headings and some rows. */
export const toCsv = (rows: readonly (readonly string[])[]) =>
  rows
    .map((r) => r.map((c) => (/[",;\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(","))
    .join("\r\n") + "\r\n";

/** What an import would do, or did. */
export interface ImportReport {
  /** True when saved; false for a check or when there are problems. */
  saved: boolean;
  add: number;
  skipped: number;
  problems: Problem[];
  notes: string[];
}
