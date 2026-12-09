import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { importBackupJson } from "@/lib/services/backup-import";
import { decryptBackup } from "@/lib/security/backup-crypto";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BACKUP_BYTES = 25 * 1024 * 1024; // 25 MB

function back(request: Request, params: Record<string, string>): NextResponse {
  const url = new URL("/settings/backup", request.url);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return NextResponse.redirect(url, 303);
}

/** Impor backup (JSON atau .json.enc) - merge tanpa duplikasi. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url), 303);
  if (user.role !== "ADMIN_KEARSIPAN") {
    return NextResponse.redirect(new URL("/forbidden", request.url), 303);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return back(request, { error: "Permintaan impor tidak valid." });
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return back(request, { error: "Pilih file backup terlebih dahulu." });
  }
  if (file.size > MAX_BACKUP_BYTES) {
    return back(request, { error: "Ukuran file melebihi 25 MB." });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let json: string;

  try {
    if (buffer.subarray(0, 8).toString("utf8") === "SIERBKP1") {
      json = decryptBackup(buffer).toString("utf8");
    } else {
      json = buffer.toString("utf8");
    }
  } catch (error) {
    return back(request, {
      error:
        error instanceof Error
          ? `File backup tidak dapat dibuka: ${error.message}`
          : "File backup tidak dapat dibuka.",
    });
  }

  try {
    const summary = await importBackupJson(json, user);

    await writeAuditLog({
      actorId: user.id,
      actorLabel: user.email,
      action: "BACKUP_RESTORED",
      entityType: "BACKUP",
      entityId: null,
      description: `Mengimpor backup: ${summary.inserted} baris baru, ${summary.skipped} dilewati`,
      metadata: {
        sourceFile: file.name.slice(0, 200),
        generatedAt: summary.generatedAt,
        inserted: summary.inserted,
        skipped: summary.skipped,
        tables: summary.tables,
      },
      ...(await getRequestContext()),
    });

    return back(request, {
      imported: "1",
      ins: String(summary.inserted),
      skip: String(summary.skipped),
    });
  } catch (error) {
    return back(request, {
      error:
        error instanceof Error
          ? `Impor gagal: ${error.message}`
          : "Impor gagal. Periksa struktur file backup.",
    });
  }
}
