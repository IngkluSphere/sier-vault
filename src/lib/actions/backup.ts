"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { unlink } from "node:fs/promises";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  backupChecksum,
  buildBackupPayload,
  encryptBackup,
  writeEncryptedBackupFile,
} from "@/lib/services/backup";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";
import { resolveStoragePath } from "@/lib/storage";

export async function createBackupAction(): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN"]);

  let saved: { fileName: string; relativePath: string } | null = null;
  let sizeBytes = 0;
  let checksum = "";
  let counts: Record<string, number> = {};

  try {
    const payload = await buildBackupPayload();
    counts = payload.counts;
    const encrypted = encryptBackup(Buffer.from(payload.json, "utf8"));
    sizeBytes = encrypted.byteLength;
    checksum = backupChecksum(encrypted);
    saved = await writeEncryptedBackupFile(encrypted);
  } catch (error) {
    redirect(
      `/settings/backup?error=${encodeURIComponent(error instanceof Error ? error.message : "Backup gagal dibuat.")}`,
    );
  }

  if (!saved) redirect("/settings/backup?error=Backup%20gagal%20dibuat.");

  const requestContext = await getRequestContext();

  try {
    await prisma.$transaction(async (tx) => {
      const record = await tx.backupRecord.create({
        data: {
          filename: saved.fileName,
          sizeBytes,
          checksumSha256: checksum,
          encryptionAlgo: "AES-256-GCM",
          status: "COMPLETED",
          createdById: user.id,
        },
      });

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "BACKUP_CREATED",
          entityType: "BACKUP",
          entityId: record.id,
          description: `Membuat backup terenkripsi ${saved.fileName}`,
          metadata: {
            sizeBytes,
            checksum,
            counts,
          },
          ...requestContext,
        },
        tx,
      );
    });
  } catch {
    // Jangan tinggalkan file tanpa catatan database.
    await unlink(resolveStoragePath(saved.relativePath)).catch(() => undefined);
    redirect("/settings/backup?error=Backup%20gagal%20dicatat.%20Coba%20lagi.");
  }

  revalidatePath("/settings/backup");
  redirect("/settings/backup?created=1");
}
