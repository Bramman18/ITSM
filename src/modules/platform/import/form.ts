import { z } from "zod";
import { DATE_FORMATS, IMPORT_MAX_BYTES, type DateFormat } from "./csv";

/** Reads what the import form sends; shared by the import actions. */
const Fields = z.object({
  text: z
    .string()
    .refine((s) => s.trim() !== "", "Choose a file, or paste the rows.")
    .refine(
      (s) => Buffer.byteLength(s) <= IMPORT_MAX_BYTES,
      "This file is too large. Split it into smaller files.",
    ),
  dateFormat: z.enum(
    Object.keys(DATE_FORMATS) as [DateFormat, ...DateFormat[]],
    "Choose how dates are written.",
  ),
});

export function readImportForm(formData: FormData) {
  const parsed = Fields.safeParse({
    text: String(formData.get("text") ?? ""),
    dateFormat: formData.get("dateFormat"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message } as const;
  return {
    ok: true,
    ...parsed.data,
    createMissing: formData.get("createMissing") === "yes",
    // Anything but an explicit import is only a check.
    save: formData.get("step") === "import",
  } as const;
}
