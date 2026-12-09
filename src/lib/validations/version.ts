import { z } from "zod";

/** FormData mengirim null bila field tidak ada. */
export const versionMetaSchema = z.object({
  changeNote: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" && value.trim() ? value.trim() : null))
    .refine((value) => value === null || value.length <= 2000, {
      message: "Catatan perubahan maksimal 2000 karakter",
    }),
});

export type VersionMetaInput = z.infer<typeof versionMetaSchema>;
