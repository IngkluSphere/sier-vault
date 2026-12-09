import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { buildBackupPayload } from "@/lib/services/backup";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Unduh data domain sebagai JSON yang dapat dibaca (khusus Admin Kearsipan). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
  }
  if (user.role !== "ADMIN_KEARSIPAN") {
    return NextResponse.json({ error: "Hanya Admin Kearsipan." }, { status: 403 });
  }

  const { json, counts } = await buildBackupPayload();
  const stamp = new Date().toISOString().slice(0, 10);

  await writeAuditLog({
    actorId: user.id,
    actorLabel: user.email,
    action: "DATA_EXPORTED",
    entityType: "BACKUP",
    entityId: null,
    description: "Mengunduh data domain sebagai JSON",
    metadata: { counts },
    ...(await getRequestContext()),
  });

  return new NextResponse(json, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="sier-vault-data-${stamp}.json"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
