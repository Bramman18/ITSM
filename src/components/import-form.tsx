"use client";

import { startTransition, useActionState, useState } from "react";
import { Alert, Button } from "@/components/ui";
import {
  DATE_FORMATS,
  IMPORT_MAX_BYTES,
  toCsv,
  type DateFormat,
  type ImportReport,
} from "@/modules/platform/import/csv";

/**
 * Checking and importing a CSV file (US-217, US-218). The text stays on the page, so
 * problems can be corrected there. The file is sent as text; nothing is stored until
 * the import. The server checks everything again when it imports.
 */

export interface ImportState {
  error?: string;
  report?: ImportReport;
}

const SHOWN_PROBLEMS = 100;
const control =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950";

/** Excel on Windows often saves CSV files in the older Windows encoding, not UTF-8. */
async function readText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function ImportForm({
  action,
  things,
  columns,
  example,
  exampleName,
  createMissing = false,
}: {
  action: (prev: ImportState, formData: FormData) => Promise<ImportState>;
  /** What is imported, one and several: ["employee", "employees"]. */
  things: readonly [string, string];
  columns: readonly { label: string; required?: boolean }[];
  example: readonly (readonly string[])[];
  exampleName: string;
  /** Offer to add departments and locations that do not exist. */
  createMissing?: boolean;
}) {
  const [state, dispatch, pending] = useActionState<ImportState, FormData>(action, {});
  const [text, setText] = useState("");
  const [dateFormat, setDateFormat] = useState<DateFormat>("iso");
  const [create, setCreate] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  // Importing is offered only for exactly what was checked.
  const current = JSON.stringify([text, dateFormat, create]);
  const [checked, setChecked] = useState<string | null>(null);
  const report = checked === current && !pending ? state.report : undefined;
  const ready = report && report.problems.length === 0 && report.add > 0;
  const count = (n: number) => `${n} ${things[n === 1 ? 0 : 1]}`;

  async function choose(file: File | undefined) {
    if (!file) return;
    if (file.size > IMPORT_MAX_BYTES) {
      setFileError("This file is too large. Split it into smaller files.");
      return;
    }
    setFileError(null);
    setText(await readText(file));
  }

  return (
    <form
      // Not `action`: React would reset the date format and tick box after every check.
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const formData = new FormData(e.currentTarget, submitter);
        setChecked(current);
        startTransition(() => dispatch(formData));
      }}
      className="flex flex-col gap-5 text-sm"
    >
      <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="font-semibold">Columns</h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          The first row must hold the headings, in any order. Required:{" "}
          <strong>
            {columns
              .filter((c) => c.required)
              .map((c) => c.label)
              .join(", ")}
          </strong>
          . Optional:{" "}
          {columns
            .filter((c) => !c.required)
            .map((c) => c.label)
            .join(", ")}
          .
        </p>
        <p>
          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${toCsv(example)}`)}`}
            download={exampleName}
            className="text-blue-600 hover:underline"
          >
            Download an example file
          </a>
        </p>
      </section>

      <label className="flex flex-col gap-1">
        <span className="font-medium">CSV file</span>
        <input
          type="file"
          accept=".csv,.txt,text/csv"
          onChange={(e) => choose(e.target.files?.[0])}
          className={control}
        />
        <span className="text-xs text-zinc-500">
          In Excel: File → Save As → CSV. The file is read into the box below.
        </span>
      </label>
      {fileError ? <Alert>{fileError}</Alert> : null}
      <label className="flex flex-col gap-1">
        <span className="font-medium">Contents</span>
        <textarea
          name="text"
          required
          rows={10}
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          wrap="off"
          placeholder="Choose a file, or paste the rows here. You can correct them before importing."
          className={`${control} font-mono text-xs`}
        />
      </label>
      <label className="flex max-w-sm flex-col gap-1">
        <span className="font-medium">Dates in the file look like</span>
        <select
          name="dateFormat"
          value={dateFormat}
          onChange={(e) => setDateFormat(e.target.value as DateFormat)}
          className={control}
        >
          {Object.entries(DATE_FORMATS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {createMissing ? (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="createMissing"
            value="yes"
            checked={create}
            onChange={(e) => setCreate(e.target.checked)}
          />
          Add departments and locations that do not exist yet
        </label>
      ) : null}

      {checked === current && state.error && !pending ? <Alert>{state.error}</Alert> : null}
      {report ? (
        <section aria-live="polite" className="flex flex-col gap-3">
          {report.problems.length > 0 ? (
            <Alert>
              {report.problems.length === 1
                ? "1 problem to correct. "
                : `${report.problems.length} problems to correct. `}
              Nothing has been saved.
            </Alert>
          ) : report.add > 0 ? (
            <Alert tone="info">
              The file is correct. {count(report.add)} will be added. Nothing has been saved yet.
            </Alert>
          ) : (
            <Alert tone="info">There is nothing new to add.</Alert>
          )}
          {report.notes.length > 0 ? (
            <ul className="ml-5 list-disc text-zinc-600 dark:text-zinc-400">
              {report.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          ) : null}
          {report.problems.length > 0 ? (
            <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left">
                <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
                  <tr>
                    <th className="px-4 py-3 font-medium">Row</th>
                    <th className="px-4 py-3 font-medium">Column</th>
                    <th className="px-4 py-3 font-medium">Problem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {report.problems.slice(0, SHOWN_PROBLEMS).map((p, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2">{p.row ?? "—"}</td>
                      <td className="px-4 py-2 whitespace-nowrap">{p.column ?? "—"}</td>
                      <td className="px-4 py-2">{p.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {report.problems.length > SHOWN_PROBLEMS ? (
            <p className="text-zinc-500">Only the first {SHOWN_PROBLEMS} are shown.</p>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          name="step"
          value="check"
          disabled={pending}
          className={ready ? "bg-zinc-600 hover:bg-zinc-700" : ""}
        >
          {pending ? "Working…" : "Check file"}
        </Button>
        {ready ? (
          <Button type="submit" name="step" value="import">
            Import {count(report.add)}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
