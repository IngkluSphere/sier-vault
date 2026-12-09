import { z } from "zod";
import { CONFIDENTIALITY_LEVELS } from "@/lib/auth/roles";

const optionalDate = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined))
  .refine((value) => value === undefined || !Number.isNaN(new Date(value).getTime()), {
    message: "Format tanggal tidak valid",
  })
  .transform((value) => (value ? new Date(`${value}T00:00:00`) : null));

const optionalMoney = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === undefined || value === "" ? null : value))
  .refine((value) => value === null || /^\d+(\.\d{1,2})?$/.test(value), {
    message: "Nilai kontrak harus berupa angka (tanpa titik ribuan)",
  })
  .transform((value) => (value === null ? null : value));

const optionalId = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : null));

const documentFields = {
  docNumber: z
    .string()
    .trim()
    .min(3, "Nomor dokumen minimal 3 karakter")
    .max(120, "Nomor dokumen terlalu panjang")
    .regex(/^[A-Za-z0-9./_\-\s]+$/, "Nomor dokumen hanya boleh huruf, angka, dan . / _ -"),
  title: z
    .string()
    .trim()
    .min(3, "Nama dokumen minimal 3 karakter")
    .max(255, "Nama dokumen terlalu panjang"),
  categoryId: z.string().trim().min(1, "Kategori wajib dipilih"),
  divisionId: z.string().trim().min(1, "Divisi wajib dipilih"),
  confidentiality: z.enum(CONFIDENTIALITY_LEVELS),
  docDate: optionalDate,
  validFrom: optionalDate,
  validUntil: optionalDate,
  contractValue: optionalMoney,
  picUserId: optionalId,
  notes: z
    .string()
    .trim()
    .max(2000, "Catatan terlalu panjang")
    .optional()
    .transform((value) => (value ? value : null)),
};

function expiryOrderOk(data: { validFrom: Date | null; validUntil: Date | null }) {
  if (!data.validFrom || !data.validUntil) return true;
  return data.validUntil.getTime() >= data.validFrom.getTime();
}

export const documentCreateSchema = z
  .object({
    ...documentFields,
    ocrText: z
      .string()
      .max(400_000, "Teks OCR terlalu panjang")
      .optional()
      .transform((value) => (value ? value : null)),
    ocrConfidence: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value === undefined || value === "" ? null : Number(value)))
      .refine((value) => value === null || (value >= 0 && value <= 100), {
        message: "Confidence OCR harus 0–100",
      }),
    extractedMetadata: z
      .string()
      .optional()
      .transform((value) => {
        if (!value) return [] as ExtractedMetadata[];
        try {
          const parsed = JSON.parse(value) as unknown;
          if (!Array.isArray(parsed)) return [] as ExtractedMetadata[];
          return parsed
            .filter((item): item is ExtractedMetadata => {
              if (!item || typeof item !== "object") return false;
              const record = item as Record<string, unknown>;
              return (
                typeof record.key === "string" &&
                typeof record.value === "string" &&
                typeof record.confidence === "number"
              );
            })
            .slice(0, 30);
        } catch {
          return [] as ExtractedMetadata[];
        }
      }),
  })
  .refine(expiryOrderOk, {
    message: "Tanggal kedaluwarsa tidak boleh sebelum tanggal berlaku",
    path: ["validUntil"],
  });

export type ExtractedMetadata = {
  key: string;
  value: string;
  confidence: number;
};

export const documentUpdateSchema = z
  .object({
    ...documentFields,
  })
  .refine(expiryOrderOk, {
    message: "Tanggal kedaluwarsa tidak boleh sebelum tanggal berlaku",
    path: ["validUntil"],
  });

export type DocumentCreateInput = z.infer<typeof documentCreateSchema>;
export type DocumentUpdateInput = z.infer<typeof documentUpdateSchema>;
