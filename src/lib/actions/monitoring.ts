"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { computeAtRisk, computeBucket } from "@/lib/services/monitoring";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";
import type { FollowUpStatus } from "@prisma/client";

const FOLLOW_UPS: FollowUpStatus[] = [
  "BELUM_DITINDAKLANJUTI",
  "DALAM_PROSES",
  "MENUNGGU_PERSETUJUAN",
  "BERHASIL_DIPERPANJANG",
  "TIDAK_DIPERPANJANG",
];

export async function updateFollowUpAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER", "HUKUM_BISNIS"]);
  const id = String(formData.get("id") ?? "");
  const followUp = String(formData.get("followUpStatus") ?? "") as FollowUpStatus;

  if (!id || !FOLLOW_UPS.includes(followUp)) {
    redirect("/monitoring?error=Data%20tindak%20lanjut%20tidak%20valid");
  }

  const monitoring = await prisma.contractMonitoring.findUnique({
    where: { id },
    include: {
      document: { select: { id: true, docNumber: true, validUntil: true, contractValue: true } },
    },
  });
  if (!monitoring) redirect("/monitoring?error=Data%20monitoring%20tidak%20ditemukan");

  const bucket = computeBucket(monitoring.document.validUntil, followUp);
  const hasValue = monitoring.document.contractValue !== null;
  const atRisk = computeAtRisk(bucket, followUp, hasValue);
  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.contractMonitoring.update({
      where: { id },
      data: {
        followUpStatus: followUp,
        bucket,
        isRevenueAtRisk: atRisk,
        lastCheckedAt: new Date(),
      },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "MONITORING_UPDATED",
        entityType: "CONTRACT_MONITORING",
        entityId: id,
        description: `Memperbarui tindak lanjut ${monitoring.document.docNumber} menjadi ${followUp}`,
        metadata: {
          before: monitoring.followUpStatus,
          after: followUp,
          bucket,
          isRevenueAtRisk: atRisk,
        },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/monitoring");
  revalidatePath("/dashboard");
  redirect("/monitoring?updated=1");
}

export async function runMonitoringAction(): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);
  const requestContext = await getRequestContext();

  const records = await prisma.contractMonitoring.findMany({
    include: {
      document: {
        select: {
          id: true,
          docNumber: true,
          validUntil: true,
          contractValue: true,
          picUserId: true,
        },
      },
    },
  });

  let changed = 0;
  let notified = 0;

  await prisma.$transaction(async (tx) => {
    for (const record of records) {
      const bucket = computeBucket(record.document.validUntil, record.followUpStatus);
      const hasValue = record.document.contractValue !== null;
      const atRisk = computeAtRisk(bucket, record.followUpStatus, hasValue);
      const exposure = record.document.contractValue ?? 0;

      const bucketChanged = bucket !== record.bucket;
      if (bucketChanged) changed += 1;

      await tx.contractMonitoring.update({
        where: { id: record.id },
        data: {
          bucket,
          isRevenueAtRisk: atRisk,
          exposureValue: exposure,
          lastCheckedAt: new Date(),
          nextCheckAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      if (bucketChanged && ["H90", "H30", "OVERDUE"].includes(bucket)) {
        const recipients = record.document.picUserId
          ? [{ id: record.document.picUserId }]
          : await tx.user.findMany({
              where: { deletedAt: null, isActive: true, role: { code: { in: ["ADMIN_KEARSIPAN", "HUKUM_BISNIS"] } } },
              select: { id: true },
            });

        if (recipients.length > 0) {
          await tx.notification.createMany({
            data: recipients.map((recipient) => ({
              userId: recipient.id,
              type: bucket === "OVERDUE" ? ("CONTRACT_OVERDUE" as const) : ("DOCUMENT_EXPIRING" as const),
              title:
                bucket === "OVERDUE"
                  ? `Kontrak lewat tempo: ${record.document.docNumber}`
                  : `Kontrak mendekati tempo (${bucket === "H30" ? "H-30" : "H-90"}): ${record.document.docNumber}`,
              message: `Masa berlaku berakhir ${record.document.validUntil ? record.document.validUntil.toLocaleDateString("id-ID") : "-"}. Periksa monitoring kontrak.`,
              entityType: "DOCUMENT",
              entityId: record.document.id,
            })),
          });
          notified += recipients.length;
        }
      }
    }

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "MONITORING_RUN",
        entityType: "CONTRACT_MONITORING",
        entityId: null,
        description: `Menjalankan pemeriksaan monitoring kontrak (${records.length} dokumen, ${changed} berubah)`,
        metadata: { total: records.length, changed, notified },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/monitoring");
  revalidatePath("/dashboard");
  revalidatePath("/notifications");
  redirect(`/monitoring?ran=1&changed=${changed}`);
}
