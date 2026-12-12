import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth/session";
import { canEditDocument } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  deleteStoredFile,
  detectMimeType,
  saveDocumentFile,
  storedFileExists,
} from "@/lib/storage";
import { hmacSha256, sha256 } from "@/lib/security/hash";
import { writeAuditLog } from "@/lib/services/audit";
import { versionMetaSchema } from "@/lib/validations/version";
import { getRequestContext } from "@/lib/utils/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Sesi tidak valid. Silakan masuk kembali.", 401);

  const { id } = await params;

  const document = await prisma.document.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      docNumber: true,
      title: true,
      divisionId: true,
      uploaderId: true,
      status: true,
    },
  });
  if (!document) return jsonError("Dokumen tidak ditemukan.", 404);

  if (!canEditDocument(user.role, user.id, user.divisionId, document)) {
    return jsonError("Role Anda tidak berwenang menambah versi dokumen ini.", 403);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("Permintaan unggah tidak valid.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) return jsonError("Berkas versi baru wajib dilampirkan.");
  if (file.size === 0) return jsonError("Berkas kosong.");
  if (file.size > MAX_UPLOAD_BYTES) return jsonError("Ukuran berkas melebihi batas 15 MB.", 413);

  const parsedMeta = versionMetaSchema.safeParse({ changeNote: formData.get("changeNote") });
  if (!parsedMeta.success) {
    return jsonError(parsedMeta.error.issues[0]?.message ?? "Catatan perubahan tidak valid.");
  }

  const ocrTextRaw = formData.get("ocrText");
  const ocrText =
    typeof ocrTextRaw === "string" && ocrTextRaw.trim() ? ocrTextRaw.slice(0, 400_000) : null;
  const ocrConfidenceRaw = formData.get("ocrConfidence");
  const ocrConfidenceNumber =
    typeof ocrConfidenceRaw === "string" && ocrConfidenceRaw !== ""
      ? Number(ocrConfidenceRaw)
      : null;
  const ocrConfidence =
    ocrConfidenceNumber !== null &&
    Number.isFinite(ocrConfidenceNumber) &&
    ocrConfidenceNumber >= 0 &&
    ocrConfidenceNumber <= 100
      ? ocrConfidenceNumber
      : null;

  const buffer = Buffer.from(await file.arrayBuffer());
  const actualMime = detectMimeType(buffer);
  if (!actualMime || !ALLOWED_MIME_TYPES[actualMime]) {
    return jsonError("Isi berkas tidak dikenali sebagai PDF/JPG/PNG yang valid.");
  }
  if (file.type && file.type !== "application/octet-stream" && actualMime !== file.type) {
    return jsonError("Tipe berkas tidak cocok dengan isinya. Unggah ulang berkas asli.");
  }

  const latest = await prisma.documentVersion.aggregate({
    where: { documentId: document.id },
    _max: { versionNo: true },
  });
  const versionNo = (latest._max.versionNo ?? 0) + 1;

  // Deduplikasi: berkas identik (SHA-256 sama) tidak ditulis dua kali.
  const checksum = sha256(buffer);
  const sameFile = await prisma.documentVersion.findFirst({
    where: { checksumSha256: checksum },
    orderBy: { createdAt: "desc" },
    select: { filePath: true, sizeBytes: true },
  });

  let saved: { filePath: string; sizeBytes: number; checksum: string };
  let wroteNewFile = false;

  if (sameFile && (await storedFileExists(sameFile.filePath))) {
    saved = { filePath: sameFile.filePath, sizeBytes: sameFile.sizeBytes, checksum };
  } else {
    saved = await saveDocumentFile({
      data: buffer,
      mimeType: actualMime,
      docNumber: document.docNumber,
      versionNo,
    });
    wroteNewFile = true;
  }

  const requestContext = await getRequestContext();

  try {
    const version = await prisma.$transaction(async (tx) => {
      await tx.documentVersion.updateMany({
        where: { documentId: document.id, isCurrent: true },
        data: { isCurrent: false },
      });

      const created = await tx.documentVersion.create({
        data: {
          documentId: document.id,
          versionNo,
          filePath: saved.filePath,
          fileName: file.name.slice(0, 200),
          mimeType: actualMime,
          sizeBytes: saved.sizeBytes,
          checksumSha256: saved.checksum,
          uploadedById: user.id,
          changeNote: parsedMeta.data.changeNote ?? "Revisi tanpa catatan",
          isCurrent: true,
          ocrText,
          ocrConfidence,
          ocrProcessedAt: ocrText ? new Date() : null,
        },
      });

      await tx.documentHash.create({
        data: {
          documentId: document.id,
          versionId: created.id,
          hashSha256: saved.checksum,
          hmacSignature: hmacSha256(saved.checksum),
          verifyStatus: "UNVERIFIED",
        },
      });

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "DOCUMENT_VERSION_ADDED",
          entityType: "DOCUMENT",
          entityId: document.id,
          description: `Menambahkan versi ${versionNo} untuk ${document.docNumber}`,
          metadata: {
            versionId: created.id,
            versionNo,
            sizeBytes: saved.sizeBytes,
            mimeType: actualMime,
            checksum: saved.checksum,
          },
          ...requestContext,
        },
        tx,
      );

      return created;
    });

    return NextResponse.json({ versionId: version.id, versionNo });
  } catch (error) {
    if (wroteNewFile) await deleteStoredFile(saved.filePath);

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return jsonError("Versi bentrok dengan unggahan lain. Coba lagi.", 409);
    }

    console.error("Upload versi gagal:", error);
    return jsonError("Versi baru gagal disimpan. Coba lagi.", 500);
  }
}
