import { NextResponse } from "next/server";
import path from "node:path";
import { getCurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Unduh file backup terenkripsi (khusus Admin Kearsipan). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
  }
  if (user.role !== "ADMIN_KEARSIPAN") {
    return NextResponse.json({ error: "Hanya Admin Kearsipan." }, { status: 403 });
  }

  const { id } = await params;
  const record = await prisma.backupRecord.findUnique({ where: { id } });
  if (!record) {
    return NextResponse.json({ error: "Backup tidak ditemukan." }, { status: 404 });
  }

  let data: Buffer;
  try {
    data = await readStoredFile(path.posix.join("backups", record.filename));
  } catch {
    return NextResponse.json({ error: "File backup tidak ada di penyimpanan." }, { status: 404 });
  }

  await writeAuditLog({
    actorId: user.id,
    actorLabel: user.email,
    action: "BACKUP_DOWNLOADED",
    entityType: "BACKUP",
    entityId: record.id,
    description: `Mengunduh backup ${record.filename}`,
    metadata: { sizeBytes: record.sizeBytes, checksum: record.checksumSha256 },
    ...(await getRequestContext()),
  });

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${record.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
