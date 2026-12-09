import { z } from "zod";

/** FormData mengirim null untuk field yang tidak ada di form. */
const requiredDate = (label: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (value ?? "").trim())
    .refine((value) => value.length > 0, { message: `${label} wajib diisi` })
    .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00`).getTime()), {
      message: `Format ${label.toLowerCase()} tidak valid`,
    })
    .transform((value) => new Date(`${value}T00:00:00`));

const optionalNote = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => (typeof value === "string" && value.trim() ? value.trim() : null))
  .refine((value) => value === null || value.length <= 1000, {
    message: "Catatan maksimal 1000 karakter",
  });

export const borrowRequestSchema = z
  .object({
    physicalArchiveId: z.string().trim().min(1, "Arsip fisik wajib dipilih"),
    purpose: z
      .string()
      .trim()
      .min(10, "Alasan peminjaman minimal 10 karakter")
      .max(1000, "Alasan terlalu panjang"),
    requestedFrom: requiredDate("Tanggal mulai"),
    requestedUntil: requiredDate("Tanggal selesai"),
  })
  .refine((data) => data.requestedUntil.getTime() >= data.requestedFrom.getTime(), {
    message: "Tanggal selesai tidak boleh sebelum tanggal mulai",
    path: ["requestedUntil"],
  })
  .refine(
    (data) =>
      data.requestedUntil.getTime() - data.requestedFrom.getTime() <=
      31 * 24 * 60 * 60 * 1000,
    {
      message: "Durasi peminjaman maksimal 31 hari",
      path: ["requestedUntil"],
    },
  );

export const borrowDecisionSchema = z.object({
  id: z.string().trim().min(1),
  decision: z.enum(["APPROVE", "REJECT"]),
  note: optionalNote,
});

export const borrowHandoverSchema = z.object({
  id: z.string().trim().min(1),
  dueAt: requiredDate("Batas pengembalian"),
});

export const borrowReturnSchema = z.object({
  id: z.string().trim().min(1),
  condition: z.enum(["BAIK", "RUSAK_RINGAN", "RUSAK_BERAT"]),
  note: optionalNote,
});
