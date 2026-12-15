/** Tenant short codes ("slugs"): pure rules, shared by server and client. */

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;

const RESERVED = new Set([
  "admin",
  "api",
  "app",
  "assets",
  "help",
  "nexora",
  "platform",
  "set-password",
  "sign-in",
  "static",
  "status",
  "support",
  "system",
  "www",
]);

export type SlugProblem = "length" | "format" | "reserved";

export const SLUG_PROBLEM_MESSAGES: Record<SlugProblem, string> = {
  length: `Use ${SLUG_MIN}–${SLUG_MAX} characters.`,
  format:
    "Use lowercase letters, numbers and single hyphens; start and end with a letter or number.",
  reserved: "This short code is reserved. Choose another.",
};

/** Suggest a slug from a display name, e.g. "ABC Technologies Ltd." → "abc-technologies-ltd". */
export function suggestSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
}

export function checkSlug(slug: string): SlugProblem | null {
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX) return "length";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return "format";
  if (RESERVED.has(slug)) return "reserved";
  return null;
}
