import type { Column } from "@/modules/platform/import/csv";

/** The columns of an equipment file (US-306). Safe to use in client components. */
export const ASSET_COLUMNS = [
  {
    key: "tag",
    label: "Asset tag",
    required: true,
    aliases: ["Tag", "Asset ID", "Asset number", "Asset no", "Inventory number"],
  },
  { key: "category", label: "Category", required: true, aliases: ["Type", "Asset type"] },
  { key: "manufacturer", label: "Manufacturer", aliases: ["Make", "Brand"] },
  { key: "model", label: "Model", aliases: ["Model name"] },
  { key: "serialNumber", label: "Serial number", aliases: ["Serial", "Serial no", "Service tag"] },
  { key: "status", label: "Status" },
  {
    key: "employee",
    label: "Employee ID or work email",
    aliases: ["Employee ID", "Employee", "Employee number", "Assigned to", "User"],
  },
  { key: "since", label: "Received on", aliases: ["Assigned on", "Assigned date", "Since"] },
  { key: "department", label: "Department" },
  { key: "location", label: "Location", aliases: ["Office", "Site"] },
  { key: "notes", label: "Notes", aliases: ["Note", "Remarks", "Comments"] },
  { key: "supplier", label: "Supplier", aliases: ["Vendor"] },
  { key: "orderNumber", label: "Order number", aliases: ["PO number", "Purchase order"] },
  { key: "purchaseDate", label: "Purchase date", aliases: ["Purchased on", "Date of purchase"] },
  { key: "purchaseCost", label: "Cost", aliases: ["Purchase cost", "Price"] },
  { key: "currency", label: "Currency" },
  {
    key: "warrantyEnd",
    label: "Warranty ends",
    aliases: ["Warranty end", "Warranty end date", "Warranty expiry"],
  },
] as const satisfies readonly Column<string>[];

export type AssetColumn = (typeof ASSET_COLUMNS)[number]["key"];

const row = (values: Partial<Record<AssetColumn, string>>) =>
  ASSET_COLUMNS.map((c) => values[c.key] ?? "");

export const ASSET_EXAMPLE = [
  ASSET_COLUMNS.map((c) => c.label),
  row({
    tag: "LT-0001",
    category: "Laptop",
    manufacturer: "Dell",
    model: "Latitude 5440",
    serialNumber: "ABC1234",
    status: "In use",
    employee: "EMP-001",
    since: "2024-02-05",
    department: "IT",
    location: "Head office",
    supplier: "Example Supplies",
    purchaseDate: "2024-01-31",
    purchaseCost: "1250.00",
    currency: "USD",
    warrantyEnd: "2027-01-31",
  }),
  row({
    tag: "PR-0001",
    category: "Printer",
    manufacturer: "HP",
    status: "In use",
    location: "Head office",
    notes: "Second floor",
  }),
];
