import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { canAccessFile } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";
import { stampPdfWatermark } from "@/lib/security/watermark-pdf";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function contentDisposition(fileName: string, download: boolean): string {
  const fallback = fileName.replace(/[^a-zA-Z0-9._-]+/g, "_");
  const encoded = encodeURIComponent(fileName);
  return `${download ? "attachment" : "inline"}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ versionId: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
  }

  const { versionId } = await params;

  const version = await prisma.documentVersion.findUnique({
    where: { id: versionId },
    include: {
      document: true,
    },
  });

  if (!version || version.document.deletedAt) {
    return NextResponse.json({ error: "Berkas tidak ditemukan." }, { status: 404 });
  }

  const allowed = canAccessFile(
    user.role,
    version.document.confidentiality,
    user.divisionId,
    version.document.divisionId,
  );

  if (!allowed) {
    await writeAuditLog({
      actorId: user.id,
      actorLabel: user.email,
      action: "DOCUMENT_ACCESS_DENIED",
      entityType: "DOCUMENT",
      entityId: version.documentId,
      description: `Percobaan membuka berkas ${version.document.docNumber} ditolak`,
      ...(await getRequestContext()),
    });
    return NextResponse.json({ error: "Anda tidak berwenang membuka berkas ini." }, { status: 403 });
  }

  let data: Buffer;
  try {
    data = await readStoredFile(version.filePath);
  } catch {
    return NextResponse.json({ error: "Berkas fisik tidak ditemukan di penyimpanan." }, { status: 404 });
  }

  const url = new URL(request.url);
  const download = url.searchParams.get("download") === "1";

  // Dokumen RAHASIA: watermark dibakar ke PDF saat diunduh (bukan overlay UI).
  if (
    download &&
    version.document.confidentiality === "RAHASIA" &&
    version.mimeType === "application/pdf"
  ) {
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
      data = await stampPdfWatermark(
        data,
        `RAHASIA · ${version.document.docNumber} · ${user.email} · ${stamp}`,
      );
    } catch {
      return NextResponse.json(
        { error: "Watermark gagal dibuat. Coba lagi atau hubungi Admin." },
        { status: 500 },
      );
    }
  }

  await writeAuditLog({
    actorId: user.id,
    actorLabel: user.email,
    action: download ? "DOCUMENT_DOWNLOADED" : "DOCUMENT_PREVIEWED",
    entityType: "DOCUMENT",
    entityId: version.documentId,
    description: `${download ? "Mengunduh" : "Membuka pratinjau"} ${version.document.docNumber} (${version.fileName})`,
    metadata: { versionId: version.id, versionNo: version.versionNo },
    ...(await getRequestContext()),
  });

  return new NextResponse(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": version.mimeType,
      "Content-Length": String(data.byteLength),
      "Content-Disposition": contentDisposition(version.fileName, download),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
