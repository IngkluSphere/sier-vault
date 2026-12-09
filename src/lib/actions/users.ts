"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hashPassword } from "@/lib/auth/password";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/services/audit";
import { createUserSchema, updateUserSchema } from "@/lib/validations/user";
import { getRequestContext } from "@/lib/utils/request";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function createUserAction(formData: FormData): Promise<void> {
  const actor = await requireRole(["ADMIN_KEARSIPAN"]);

  const parsed = createUserSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    roleId: formData.get("roleId"),
    divisionId: formData.get("divisionId"),
  });

  if (!parsed.success) {
    fail("/settings/users/new", parsed.error.issues[0]?.message ?? "Data pengguna tidak valid.");
  }

  const input = parsed.data;

  const role = await prisma.role.findUnique({ where: { id: input.roleId } });
  if (!role) fail("/settings/users/new", "Role tidak ditemukan.");

  if (input.divisionId) {
    const division = await prisma.division.findUnique({ where: { id: input.divisionId } });
    if (!division) fail("/settings/users/new", "Divisi tidak ditemukan.");
  }

  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, deletedAt: true },
  });
  if (existing) {
    fail(
      "/settings/users/new",
      existing.deletedAt
        ? "Email ini pernah dipakai akun yang dihapus. Gunakan email lain."
        : "Email sudah terdaftar.",
    );
  }

  const passwordHash = await hashPassword(input.password);
  const requestContext = await getRequestContext();

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        roleId: role.id,
        divisionId: input.divisionId,
        isActive: true,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        actorLabel: actor.email,
        action: "USER_CREATED",
        entityType: "USER",
        entityId: user.id,
        description: `Menambahkan pengguna ${user.name} (${user.email}) sebagai ${role.name}`,
        metadata: { role: role.code, divisionId: input.divisionId },
        ...requestContext,
      },
      tx,
    );

    return user;
  });

  revalidatePath("/settings/users");
  redirect(`/settings/users/${created.id}?created=1`);
}

export async function updateUserAction(formData: FormData): Promise<void> {
  const actor = await requireRole(["ADMIN_KEARSIPAN"]);
  const userId = String(formData.get("id") ?? "");
  if (!userId) redirect("/settings/users");

  const existing = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    include: { role: true, division: true },
  });
  if (!existing) redirect("/settings/users?error=Pengguna%20tidak%20ditemukan");

  const parsed = updateUserSchema.safeParse({
    name: formData.get("name"),
    roleId: formData.get("roleId"),
    divisionId: formData.get("divisionId"),
    isActive: formData.get("isActive"),
    password: formData.get("password"),
  });

  const editPath = `/settings/users/${userId}`;
  if (!parsed.success) {
    fail(editPath, parsed.error.issues[0]?.message ?? "Data pengguna tidak valid.");
  }

  const input = parsed.data;

  const role = await prisma.role.findUnique({ where: { id: input.roleId } });
  if (!role) fail(editPath, "Role tidak ditemukan.");

  if (input.divisionId) {
    const division = await prisma.division.findUnique({ where: { id: input.divisionId } });
    if (!division) fail(editPath, "Divisi tidak ditemukan.");
  }

  const roleChanged = existing.roleId !== role.id;
  const deactivated = existing.isActive && !input.isActive;

  if (existing.id === actor.id && roleChanged) {
    fail(editPath, "Anda tidak dapat mengubah role akun sendiri.");
  }

  if (existing.id === actor.id && deactivated) {
    fail(editPath, "Anda tidak dapat menonaktifkan akun sendiri.");
  }

  if (existing.role.code === "ADMIN_KEARSIPAN" && (roleChanged || deactivated)) {
    const otherActiveAdmins = await prisma.user.count({
      where: {
        roleId: existing.roleId,
        isActive: true,
        deletedAt: null,
        id: { not: existing.id },
      },
    });

    if (otherActiveAdmins === 0) {
      fail(editPath, "Minimal satu Admin Kearsipan aktif harus tersisa.");
    }
  }

  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existing.id },
      data: {
        name: input.name,
        roleId: role.id,
        divisionId: input.divisionId,
        isActive: input.isActive,
        // Mengaktifkan akun sekaligus menyetujui pendaftaran yang tertunda.
        ...(input.isActive ? { pendingApproval: false } : {}),
        ...(passwordHash ? { passwordHash } : {}),
      },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        actorLabel: actor.email,
        action: "USER_UPDATED",
        entityType: "USER",
        entityId: existing.id,
        description: `Memperbarui pengguna ${input.name} (${existing.email})`,
        metadata: {
          before: {
            name: existing.name,
            role: existing.role.code,
            divisionId: existing.divisionId,
            isActive: existing.isActive,
          },
          after: {
            name: input.name,
            role: role.code,
            divisionId: input.divisionId,
            isActive: input.isActive,
          },
          passwordReset: Boolean(passwordHash),
        },
        ...requestContext,
      },
      tx,
    );

    if (roleChanged) {
      await writeAuditLog(
        {
          actorId: actor.id,
          actorLabel: actor.email,
          action: "USER_ROLE_CHANGED",
          entityType: "USER",
          entityId: existing.id,
          description: `Mengubah role ${existing.email} dari ${existing.role.name} menjadi ${role.name}`,
          metadata: { from: existing.role.code, to: role.code },
          ...requestContext,
        },
        tx,
      );
    }
  });

  revalidatePath("/settings/users");
  revalidatePath(editPath);
  redirect(`${editPath}?updated=1`);
}

export async function approveUserAction(formData: FormData): Promise<void> {
  const actor = await requireRole(["ADMIN_KEARSIPAN"]);
  const userId = String(formData.get("id") ?? "");
  if (!userId) redirect("/settings/users");

  const target = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: { id: true, name: true, email: true, pendingApproval: true, role: { select: { name: true } } },
  });
  if (!target) redirect("/settings/users?error=Pengguna%20tidak%20ditemukan");
  if (!target.pendingApproval) redirect("/settings/users?error=Tidak%20ada%20pendaftaran%20yang%20menunggu");

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: { pendingApproval: false, isActive: true },
    });

    await tx.notification.create({
      data: {
        userId: target.id,
        type: "USER_REGISTRATION",
        title: "Pendaftaran disetujui",
        message: `Akun Anda disetujui sebagai ${target.role.name}. Silakan masuk.`,
        entityType: "USER",
        entityId: target.id,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        actorLabel: actor.email,
        action: "USER_APPROVED",
        entityType: "USER",
        entityId: target.id,
        description: `Menyetujui pendaftaran ${target.name} (${target.email})`,
        metadata: { role: target.role.name },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/settings/users");
  revalidatePath("/notifications");
  redirect("/settings/users?approved=1");
}

export async function rejectUserAction(formData: FormData): Promise<void> {
  const actor = await requireRole(["ADMIN_KEARSIPAN"]);
  const userId = String(formData.get("id") ?? "");
  if (!userId) redirect("/settings/users");

  const target = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    select: { id: true, name: true, email: true, pendingApproval: true },
  });
  if (!target) redirect("/settings/users?error=Pengguna%20tidak%20ditemukan");
  if (!target.pendingApproval) redirect("/settings/users?error=Tidak%20ada%20pendaftaran%20yang%20menunggu");

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: { pendingApproval: false, isActive: false, deletedAt: new Date() },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        actorLabel: actor.email,
        action: "USER_REJECTED",
        entityType: "USER",
        entityId: target.id,
        description: `Menolak pendaftaran ${target.name} (${target.email})`,
        metadata: {},
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/settings/users");
  redirect("/settings/users?rejected=1");
}
