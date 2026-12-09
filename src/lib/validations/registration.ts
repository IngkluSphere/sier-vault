import { z } from "zod";

const passwordSchema = z
  .string()
  .min(8, "Kata sandi minimal 8 karakter")
  .regex(/[A-Za-z]/, "Kata sandi harus memuat huruf")
  .regex(/[0-9]/, "Kata sandi harus memuat angka");

export const registrationSchema = z
  .object({
    name: z.string().trim().min(3, "Nama minimal 3 karakter").max(120),
    nik: z
      .string()
      .trim()
      .regex(/^\d{16}$/, "NIK harus 16 digit angka"),
    email: z.string().trim().toLowerCase().email("Format email tidak valid").max(160),
    phone: z
      .string()
      .trim()
      .regex(/^(\+62|62|0)8[1-9][0-9]{6,11}$/, "Nomor HP tidak valid (contoh: 081234567890)"),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Konfirmasi kata sandi tidak cocok",
    path: ["confirmPassword"],
  });

export type RegistrationInput = z.infer<typeof registrationSchema>;
