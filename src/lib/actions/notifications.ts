"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { notificationTarget } from "@/lib/notifications";

export async function markNotificationRead(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  await prisma.notification.updateMany({
    where: { id, userId: user.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

export async function markAllNotificationsRead(): Promise<void> {
  const user = await requireUser();

  await prisma.notification.updateMany({
    where: { userId: user.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });

  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}

/**
 * Tandai dibaca lalu langsung menuju halaman terkait (dokumen/peminjaman/dll).
 * Dipakai tombol "Buka" pada daftar notifikasi.
 */
export async function openNotificationAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/notifications");

  const notification = await prisma.notification.findFirst({
    where: { id, userId: user.id },
    select: { id: true, isRead: true, entityType: true, entityId: true },
  });

  if (!notification) redirect("/notifications");

  if (!notification.isRead) {
    await prisma.notification.update({
      where: { id: notification.id },
      data: { isRead: true, readAt: new Date() },
    });
    revalidatePath("/notifications");
    revalidatePath("/dashboard");
  }

  const target = notificationTarget(
    notification.entityType,
    notification.entityId,
    user.role,
  );

  redirect(target?.href ?? "/notifications");
}
