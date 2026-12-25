/** Pure rules, names and shared types for IT assets. Safe in client components. */

export const ASSET_CATEGORIES = [
  "LAPTOP",
  "DESKTOP",
  "MONITOR",
  "PHONE",
  "TABLET",
  "PRINTER",
  "NETWORK",
  "SERVER",
  "ACCESSORY",
  "OTHER",
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

export const ASSET_STATUSES = ["IN_STOCK", "IN_USE", "IN_REPAIR", "LOST", "RETIRED"] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
/** What a new record can start as; the other states only follow later. */
export const FIRST_STATUSES = ["IN_STOCK", "IN_USE"] as const satisfies readonly AssetStatus[];

export const CATEGORY_LABELS: Record<AssetCategory, string> = {
  LAPTOP: "Laptop",
  DESKTOP: "Desktop computer",
  MONITOR: "Monitor",
  PHONE: "Phone",
  TABLET: "Tablet",
  PRINTER: "Printer",
  NETWORK: "Network device",
  SERVER: "Server",
  ACCESSORY: "Accessory",
  OTHER: "Other",
};

export const STATUS_LABELS: Record<AssetStatus, string> = {
  IN_STOCK: "In stock",
  IN_USE: "In use",
  IN_REPAIR: "In repair",
  LOST: "Lost or stolen",
  RETIRED: "Retired",
};

export const NOTE_MAX = 500;
/** A warranty that ends within this many days is worth looking at. */
export const WARRANTY_SOON_DAYS = 90;

/** Somebody can only have equipment that exists and works, or is being repaired for them. */
export const keepsHolder = (status: AssetStatus) => status === "IN_USE" || status === "IN_REPAIR";
export const canHandOver = (status: AssetStatus) => status !== "LOST" && status !== "RETIRED";
/** Why something is gone must be known later, for example for the insurance. */
export const needsReason = (status: AssetStatus) => status === "LOST" || status === "RETIRED";

/** "Laptop Dell Latitude 5440": how people recognise it. */
export const describeAsset = (a: {
  category: AssetCategory;
  manufacturer: string | null;
  model: string | null;
}) => [CATEGORY_LABELS[a.category], a.manufacturer, a.model].filter(Boolean).join(" ");
