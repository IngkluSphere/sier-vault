import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";
import { resolveStoragePath } from "@/lib/storage";
import { sha256 } from "@/lib/security/hash";
import {
  BACKUP_MAGIC,
  decryptBackup,
  encryptBackup,
} from "@/lib/security/backup-crypto";

/**
 * Backup data aplikasi (metadata database) - bukan file dokumen.
 * Format terenkripsi: "SIERBKP1" + IV(12) + TAG(16) + ciphertext (AES-256-GCM).
 * Dekripsi CLI: `npm run backup:decrypt -- storage/backups/<file>.enc`.
 */

export { BACKUP_MAGIC, decryptBackup, encryptBackup };

/** Kumpulkan data domain menjadi JSON yang dapat dibaca (tanpa hash sandi). */
export async function buildBackupPayload(): Promise<{
  json: string;
  counts: Record<string, number>;
}> {
  const [
    companies,
    divisions,
    roles,
    users,
    categories,
    documents,
    versions,
    metadata,
    hashes,
    buildings,
    rooms,
    cabinets,
    shelves,
    boxes,
    physicals,
    qrCodes,
    movements,
    borrowRequests,
    borrowRecords,
    approvals,
    approvalHistories,
    monitoring,
    notifications,
    auditLogs,
  ] = await Promise.all([
    prisma.company.findMany(),
    prisma.division.findMany(),
    prisma.role.findMany(),
    prisma.user.findMany(),
    prisma.documentCategory.findMany(),
    prisma.document.findMany(),
    prisma.documentVersion.findMany(),
    prisma.documentMetadata.findMany(),
    prisma.documentHash.findMany(),
    prisma.archiveBuilding.findMany(),
    prisma.archiveRoom.findMany(),
    prisma.archiveCabinet.findMany(),
    prisma.archiveShelf.findMany(),
    prisma.archiveBox.findMany(),
    prisma.physicalArchive.findMany(),
    prisma.qrCode.findMany(),
    prisma.documentMovement.findMany(),
    prisma.borrowRequest.findMany(),
    prisma.borrowRecord.findMany(),
    prisma.approvalWorkflow.findMany(),
    prisma.approvalHistory.findMany(),
    prisma.contractMonitoring.findMany(),
    prisma.notification.findMany(),
    prisma.auditLog.findMany(),
  ]);

  // Decimal/Date diserialisasi oleh JSON.stringify bawaan Prisma.
  const plain = <T>(rows: T): T => JSON.parse(JSON.stringify(rows)) as T;
  const safeUsers = users.map(({ passwordHash: _passwordHash, ...rest }) => rest);

  const data = {
    companies: plain(companies),
    divisions: plain(divisions),
    roles: plain(roles),
    users: plain(safeUsers),
    categories: plain(categories),
    documents: plain(documents),
    versions: plain(versions),
    metadata: plain(metadata),
    hashes: plain(hashes),
    buildings: plain(buildings),
    rooms: plain(rooms),
    cabinets: plain(cabinets),
    shelves: plain(shelves),
    boxes: plain(boxes),
    physicals: plain(physicals),
    qrCodes: plain(qrCodes),
    movements: plain(movements),
    borrowRequests: plain(borrowRequests),
    borrowRecords: plain(borrowRecords),
    approvals: plain(approvals),
    approvalHistories: plain(approvalHistories),
    monitoring: plain(monitoring),
    notifications: plain(notifications),
    auditLogs: plain(auditLogs),
  };

  const payload = {
    format: "SIER-Vault backup data",
    version: 1,
    generatedAt: new Date().toISOString(),
    note: "Metadata database. File dokumen fisik-digital tidak termasuk. Hash kata sandi tidak disertakan.",
    data,
  };

  const counts = Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, Array.isArray(value) ? value.length : 0]),
  );

  return { json: JSON.stringify(payload, null, 2), counts };
}

export async function writeEncryptedBackupFile(encrypted: Buffer): Promise<{
  fileName: string;
  relativePath: string;
}> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const fileName = `sier-vault-backup-${stamp}.json.enc`;
  const relativePath = path.posix.join("backups", fileName);
  const absolute = resolveStoragePath(relativePath);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, encrypted);
  return { fileName, relativePath };
}

export function backupChecksum(encrypted: Buffer): string {
  return sha256(encrypted);
}
