import { z } from "zod";

/** FormData mengirim null untuk field yang tidak ada di form. */
const optionalId = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => (typeof value === "string" && value.trim() ? value.trim() : null));

const optionalText = (max: number) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" && value.trim() ? value.trim() : null))
    .refine((value) => value === null || value.length <= max, {
      message: `Maksimal ${max} karakter`,
    });

export const PHYSICAL_CONDITIONS = ["BAIK", "RUSAK_RINGAN", "RUSAK_BERAT"] as const;
export const PHYSICAL_AVAILABILITIES = [
  "STORED",
  "UNDER_REVIEW",
  "MOVED",
  "MISSING",
  "DAMAGED",
] as const;

export const physicalRegisterSchema = z.object({
  documentId: z.string().trim().min(1, "Dokumen wajib dipilih"),
  boxId: optionalId,
  condition: z.enum(PHYSICAL_CONDITIONS).default("BAIK"),
  custodianUserId: optionalId,
  notes: optionalText(2000),
});

export const physicalUpdateSchema = z.object({
  id: z.string().trim().min(1),
  boxId: optionalId,
  condition: z.enum(PHYSICAL_CONDITIONS),
  availability: z.enum(PHYSICAL_AVAILABILITIES),
  custodianUserId: optionalId,
  notes: optionalText(2000),
});

export const physicalMoveSchema = z.object({
  id: z.string().trim().min(1),
  toBoxId: z.string().trim().min(1, "Boks tujuan wajib dipilih"),
  reason: z.enum(["RELOCATION", "INSPECTION", "OTHER"]),
  notes: optionalText(500),
});
