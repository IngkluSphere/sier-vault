"use server";

import { redirect } from "next/navigation";
import { hashPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/db";
import { registrationSchema } from "@/lib/validations/registration";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export type RegisterState = { error: string | null };

/**
 * Pendaftaran mandiri dari halaman login.
 * Akun dibuat NONAKTIF dengan role awal Staf Umum dan menunggu persetujuan
 * Admin Kearsipan. Admin dapat mengubah role setelah menyetujui.
 */
export async function registerAction(
  _prevState: RegisterState,
  formData: FormData,
): Promise<RegisterState> {
  const parsed = registrationSchema.safeParse({
    name: formData.get("name"),
    nik: formData.get("nik"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data pendaftaran tidak valid." };
  }

  const { name, nik, email, phone, password } = parsed.data;

  const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existingEmail) {
    return { error: "Email sudah terdaftar. Gunakan email lain atau masuk." };
  }

  const existingNik = await prisma.user.findFirst({ where: { nik }, select: { id: true } });
  if (existingNik) {
    return { error: "NIK sudah terdaftar." };
  }

  const defaultRole = await prisma.role.findUnique({ where: { code: "STAF_UMUM" } });
  if (!defaultRole) {
    return { error: "Role awal belum tersedia. Hubungi Admin Kearsipan." };
  }

  const passwordHash = await hashPassword(password);
  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        nik,
        phone,
        passwordHash,
        roleId: defaultRole.id,
        isActive: false,
        pendingApproval: true,
      },
    });

    const admins = await tx.user.findMany({
      where: { deletedAt: null, isActive: true, role: { code: "ADMIN_KEARSIPAN" } },
      select: { id: true },
    });

    if (admins.length > 0) {
      await tx.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: "USER_REGISTRATION" as const,
          title: "Pendaftaran akun baru",
          message: `${name} (${email}) mendaftar dan menunggu persetujuan.`,
          entityType: "USER",
          entityId: user.id,
        })),
      });
    }

    await writeAuditLog(
      {
        actorLabel: email,
        action: "USER_REGISTERED",
        entityType: "USER",
        entityId: user.id,
        description: `Pendaftaran akun baru: ${name} (${email})`,
        metadata: { nik, phone, defaultRole: defaultRole.code },
        ...requestContext,
      },
      tx,
    );
  });

  redirect("/login?registered=1");
}
