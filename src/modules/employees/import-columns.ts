import type { Column } from "@/modules/platform/import/csv";

/** The columns of an employee file (US-217). Safe to use in client components. */
export const EMPLOYEE_COLUMNS = [
  {
    key: "employeeNumber",
    label: "Employee ID",
    required: true,
    aliases: ["Employee number", "Employee no", "Staff ID", "Staff number"],
  },
  { key: "firstName", label: "First name", required: true, aliases: ["Given name"] },
  { key: "lastName", label: "Last name", required: true, aliases: ["Surname", "Family name"] },
  { key: "workEmail", label: "Work email", aliases: ["Email", "Email address"] },
  { key: "jobTitle", label: "Job title", aliases: ["Title", "Position"] },
  { key: "employmentType", label: "Employment type" },
  { key: "status", label: "Status" },
  {
    key: "startDate",
    label: "Start date",
    required: true,
    aliases: ["Hire date", "Joining date", "Date of joining"],
  },
  { key: "exitDate", label: "Exit date", aliases: ["End date", "Leaving date"] },
  { key: "department", label: "Department" },
  { key: "location", label: "Location", aliases: ["Office", "Site"] },
  {
    key: "manager",
    label: "Manager employee ID",
    aliases: ["Manager ID", "Manager", "Manager employee number"],
  },
] as const satisfies readonly Column<string>[];

export type EmployeeColumn = (typeof EMPLOYEE_COLUMNS)[number]["key"];

export const EMPLOYEE_EXAMPLE = [
  EMPLOYEE_COLUMNS.map((c) => c.label),
  [
    "EMP-001",
    "Nina",
    "Patel",
    "nina.patel@example.com",
    "Head of IT",
    "Full-time",
    "Active",
    "2021-03-01",
    "",
    "IT",
    "Head office",
    "",
  ],
  [
    "EMP-002",
    "Omar",
    "Haddad",
    "omar.haddad@example.com",
    "Support Engineer",
    "Full-time",
    "Active",
    "2023-09-18",
    "",
    "IT",
    "Head office",
    "EMP-001",
  ],
];
