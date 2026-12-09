import { z } from "zod";

const codeSchema = z
  .string()
  .trim()
  .min(1, "Kode wajib diisi")
  .max(30, "Kode maksimal 30 karakter")
  .regex(/^[A-Za-z0-9.\-_/]+$/, "Kode hanya boleh huruf, angka, dan . - _ /");

const nameSchema = z
  .string()
  .trim()
  .min(2, "Nama minimal 2 karakter")
  .max(120, "Nama maksimal 120 karakter");

/** FormData mengirim null untuk field yang tidak ada di form. */
const optionalText = (max: number, message?: string) =>
  z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" && value.trim() ? value.trim() : null))
    .refine((value) => value === null || value.length <= max, {
      message: message ?? `Maksimal ${max} karakter`,
    });

const optionalParent = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => (typeof value === "string" && value.trim() ? value.trim() : null));

const capacityField = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => (value === undefined || value === null || value === "" ? 25 : Number(value)))
  .refine((value) => Number.isInteger(value) && value >= 1 && value <= 500, {
    message: "Kapasitas boks harus 1–500",
  });

export const LOCATION_TYPES = ["building", "room", "cabinet", "shelf", "box"] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const locationSchema = z.object({
  type: z.enum(LOCATION_TYPES),
  parentId: optionalParent,
  code: codeSchema,
  name: nameSchema,
  floor: optionalText(30),
  address: optionalText(300),
  capacity: capacityField,
});

export type LocationInput = z.infer<typeof locationSchema>;

export const locationUpdateSchema = z.object({
  type: z.enum(LOCATION_TYPES),
  id: z.string().trim().min(1),
  code: codeSchema,
  name: nameSchema,
  floor: optionalText(30),
  address: optionalText(300),
  capacity: capacityField,
});

export type LocationUpdateInput = z.infer<typeof locationUpdateSchema>;
