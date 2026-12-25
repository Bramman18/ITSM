import type { Column } from "@/modules/platform/import/csv";

/** The columns of a file with existing access (US-218). Safe to use in client components. */
export const ACCESS_COLUMNS = [
  {
    key: "employeeNumber",
    label: "Employee ID",
    required: true,
    aliases: ["Employee number", "Employee no", "Staff ID", "Staff number"],
  },
  {
    key: "application",
    label: "Application",
    required: true,
    aliases: ["Application name", "App"],
  },
  { key: "since", label: "Since", aliases: ["Since date", "Access since", "Granted"] },
  { key: "note", label: "Note", aliases: ["Reason", "Comment"] },
] as const satisfies readonly Column<string>[];

export const ACCESS_EXAMPLE = [
  ACCESS_COLUMNS.map((c) => c.label),
  ["EMP-001", "Payroll", "2022-05-01", "Approves the monthly run"],
  ["EMP-002", "GitHub", "", ""],
];
