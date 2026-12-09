import { z } from "zod";

const passwordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter")
  .regex(/[A-Za-z]/, "Kata sandi harus memuat huruf")
  .regex(/[0-9]/, "Kata sandi harus memuat angka");

export const createUserSchema = z.object({
  name: z.string().trim().min(3, "Nama minimal 3 karakter").max(120),
  email: z.string().trim().toLowerCase().email("Format email tidak valid").max(160),
  password: passwordSchema,
  roleId: z.string().trim().min(1, "Role wajib dipilih"),
  divisionId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : null)),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(3, "Nama minimal 3 karakter").max(120),
  roleId: z.string().trim().min(1, "Role wajib dipilih"),
  divisionId: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : null)),
  isActive: z
    .union([z.literal("on"), z.literal("true"), z.literal(""), z.null(), z.undefined()])
    .transform((value) => value === "on" || value === "true"),
  password: z
    .string()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null))
    .refine((value) => value === null || passwordSchema.safeParse(value).success, {
      message: "Kata sandi baru minimal 8 karakter dan memuat huruf serta angka",
    }),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
