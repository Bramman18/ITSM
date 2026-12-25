import type { LicenceType } from "@/generated/prisma/enums";

/** Rules of software licences without database access (US-307, US-308). Safe in client components. */

export const LICENCE_TYPES = ["SUBSCRIPTION", "PERPETUAL"] as const satisfies LicenceType[];
export const TYPE_LABELS: Record<LicenceType, string> = {
  SUBSCRIPTION: "Subscription",
  PERPETUAL: "Bought once",
};

export const SEATS_MAX = 1_000_000;
export const ENDING_SOON_DAYS = 60;

export const LICENCE_VIEWS = ["ending", "over", "leavers", "ended"] as const;
export type LicenceView = (typeof LICENCE_VIEWS)[number];

/** How many more people have it than were bought; no number of seats means no limit. */
export const tooMany = (seats: number | null, used: number) =>
  seats === null ? 0 : Math.max(0, used - seats);

/** The last day still counts. Days are `YYYY-MM-DD`. */
export const hasEnded = (endDate: string | null, today: string) =>
  endDate !== null && endDate < today;

export const seatsText = (seats: number | null, used: number | null) => {
  const bought = seats === null ? "No limit" : `${seats} ${seats === 1 ? "seat" : "seats"}`;
  if (used === null) return bought;
  return seats === null ? `${used} used, no limit` : `${used} of ${seats} used`;
};
