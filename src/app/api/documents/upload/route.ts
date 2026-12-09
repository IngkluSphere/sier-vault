import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth/session";
import { canSetConfidentiality, canUploadCategory } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentCreateSchema } from "@/lib/validations/document";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  deleteStoredFile,
  detectMimeType,
  saveDocumentFile,
  storedFileExists,
} from "@/lib/storage";
import { sha256 } from "@/lib/security/hash";
import { hmacSha256 } from "@/lib/security/hash";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function formString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  if (typeof value !== "string") return undefined;
  return value;
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("Sesi tidak valid. Silakan masuk kembali.", 401);

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return jsonError("Permintaan unggah tidak valid.");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonError("Berkas dokumen wajib dilampirkan.");
  }

  if (file.size === 0) return jsonError("Berkas kosong.");
  if (file.size > MAX_UPLOAD_BYTES) {
    return jsonError("Ukuran berkas melebihi batas 15 MB.", 413);
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const actualMime = detectMimeType(buffer);
  if (!actualMime || !ALLOWED_MIME_TYPES[actualMime]) {
    return jsonError("Isi berkas tidak dikenali sebagai PDF/JPG/PNG yang valid.");
  }
  // Magic bytes adalah sumber kebenaran. Content-Type dari browser boleh
  // berbeda (mis. application/octet-stream), tetapi tidak boleh menyesatkan.
  if (file.type && file.type !== "application/octet-stream" && actualMime !== file.type) {
    return jsonError("Tipe berkas tidak cocok dengan isinya. Unggah ulang berkas asli.");
  }

  const parsed = documentCreateSchema.safeParse({
    docNumber: formString(formData, "docNumber"),
    title: formString(formData, "title"),
    categoryId: formString(formData, "categoryId"),
    divisionId: formString(formData, "divisionId"),
    confidentiality: formString(formData, "confidentiality"),
    docDate: formString(formData, "docDate"),
    validFrom: formString(formData, "validFrom"),
    validUntil: formString(formData, "validUntil"),
    contractValue: formString(formData, "contractValue"),
    picUserId: formString(formData, "picUserId"),
    notes: formString(formData, "notes"),
    ocrText: formString(formData, "ocrText"),
    ocrConfidence: formString(formData, "ocrConfidence"),
    extractedMetadata: formString(formData, "extractedMetadata"),
  });

  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Data dokumen tidak valid.");
  }

  const input = parsed.data;

  const category = await prisma.documentCategory.findUnique({
    where: { id: input.categoryId },
  });
  if (!category) return jsonError("Kategori dokumen tidak ditemukan.");
  if (!canUploadCategory(user.role, category.code)) {
    return jsonError("Role Anda tidak berwenang mengunggah kategori ini.", 403);
  }

  const divisionId =
    user.role === "ADMIN_KEARSIPAN" ? input.divisionId : user.divisionId ?? "";
  if (!divisionId) {
    return jsonError("Akun Anda belum memiliki divisi. Hubungi Admin Kearsipan.", 403);
  }

  const division = await prisma.division.findUnique({ where: { id: divisionId } });
  if (!division) return jsonError("Divisi tidak ditemukan.");

  if (!canSetConfidentiality(user.role, input.confidentiality)) {
    return jsonError("Role Anda tidak boleh menetapkan tingkat kerahasiaan ini.", 403);
  }

  if (category.requiresExpiry && !input.validUntil) {
    return jsonError(`Kategori ${category.name} membutuhkan tanggal kedaluwarsa.`);
  }
  if (category.requiresValue && (input.contractValue === null || input.contractValue === undefined)) {
    return jsonError(`Kategori ${category.name} membutuhkan nilai kontrak.`);
  }

  if (input.picUserId) {
    const pic = await prisma.user.findFirst({
      where: { id: input.picUserId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (!pic) return jsonError("PIC yang dipilih tidak valid.");
  }

  const duplicate = await prisma.document.findUnique({
    where: { docNumber: input.docNumber },
    select: { id: true },
  });
  if (duplicate) return jsonError("Nomor dokumen sudah digunakan.", 409);

  const company = await prisma.company.findFirst({ select: { id: true } });
  if (!company) return jsonError("Data perusahaan belum tersedia. Jalankan seed terlebih dahulu.", 500);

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
      docNumber: input.docNumber,
      versionNo: 1,
    });
    wroteNewFile = true;
  }

  const requestContext = await getRequestContext();

  try {
    const document = await prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          docNumber: input.docNumber,
          title: input.title,
          categoryId: category.id,
          divisionId: division.id,
          companyId: company.id,
          confidentiality: input.confidentiality,
          status: "DRAFT",
          docDate: input.docDate,
          validFrom: input.validFrom,
          validUntil: input.validUntil,
          contractValue: input.contractValue,
          picUserId: input.picUserId,
          uploaderId: user.id,
          notes: input.notes,
        },
      });

      const version = await tx.documentVersion.create({
        data: {
          documentId: created.id,
          versionNo: 1,
          filePath: saved.filePath,
          fileName: file.name.slice(0, 200),
          mimeType: actualMime,
          sizeBytes: saved.sizeBytes,
          checksumSha256: saved.checksum,
          uploadedById: user.id,
          changeNote: "Unggahan awal",
          isCurrent: true,
          ocrText: input.ocrText,
          ocrConfidence: input.ocrConfidence,
          ocrProcessedAt: input.ocrText ? new Date() : null,
        },
      });

      await tx.documentHash.create({
        data: {
          documentId: created.id,
          versionId: version.id,
          hashSha256: saved.checksum,
          hmacSignature: hmacSha256(saved.checksum),
          verifyStatus: "UNVERIFIED",
        },
      });

      if (input.extractedMetadata.length > 0) {
        const seen = new Set<string>();
        const rows = input.extractedMetadata
          .filter((item) => {
            if (item.key.length === 0 || item.key.length > 80) return false;
            if (seen.has(item.key)) return false;
            seen.add(item.key);
            return true;
          })
          .map((item) => ({
            documentId: created.id,
            key: item.key,
            value: item.value.slice(0, 4000),
            source: "OCR" as const,
            confidence: Math.round(item.confidence * 100) / 100,
          }));

        if (rows.length > 0) {
          await tx.documentMetadata.createMany({ data: rows });
        }
      }

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "DOCUMENT_CREATED",
          entityType: "DOCUMENT",
          entityId: created.id,
          description: `Mengunggah ${created.docNumber} — ${created.title}`,
          metadata: {
            sizeBytes: saved.sizeBytes,
            mimeType: actualMime,
            ocrUsed: Boolean(input.ocrText),
            checksum: saved.checksum,
          },
          ...requestContext,
        },
        tx,
      );

      return created;
    });

    return NextResponse.json({
      documentId: document.id,
      docNumber: document.docNumber,
    });
  } catch (error) {
    if (wroteNewFile) await deleteStoredFile(saved.filePath);

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return jsonError("Nomor dokumen sudah digunakan.", 409);
    }

    console.error("Upload dokumen gagal:", error);
    return jsonError("Dokumen gagal disimpan. Coba lagi atau hubungi Admin.", 500);
  }
}
