"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import {
  can,
  canEditDocument,
  canSetConfidentiality,
  canUploadCategory,
} from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { sha256 } from "@/lib/security/hash";
import { readStoredFile } from "@/lib/storage";
import { documentUpdateSchema } from "@/lib/validations/document";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

function fail(documentId: string, message: string): never {
  redirect(`/documents/${documentId}/edit?error=${encodeURIComponent(message)}`);
}

export async function updateDocumentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const documentId = String(formData.get("id") ?? "");
  if (!documentId) redirect("/documents");

  const existing = await prisma.document.findFirst({
    where: { id: documentId, deletedAt: null },
    include: { category: true },
  });

  if (!existing) redirect("/documents?error=Dokumen%20tidak%20ditemukan");

  if (!canEditDocument(user.role, user.id, user.divisionId, existing)) {
    fail(documentId, "Role Anda tidak berwenang mengubah metadata dokumen ini.");
  }

  const parsed = documentUpdateSchema.safeParse({
    docNumber: formData.get("docNumber"),
    title: formData.get("title"),
    categoryId: formData.get("categoryId"),
    divisionId: formData.get("divisionId"),
    confidentiality: formData.get("confidentiality"),
    docDate: formData.get("docDate"),
    validFrom: formData.get("validFrom"),
    validUntil: formData.get("validUntil"),
    contractValue: formData.get("contractValue"),
    picUserId: formData.get("picUserId"),
    notes: formData.get("notes"),
  });

  if (!parsed.success) {
    fail(documentId, parsed.error.issues[0]?.message ?? "Data dokumen tidak valid.");
  }

  const input = parsed.data;

  const category = await prisma.documentCategory.findUnique({
    where: { id: input.categoryId },
  });
  if (!category) fail(documentId, "Kategori tidak ditemukan.");

  if (!canUploadCategory(user.role, category.code) && user.role !== "ADMIN_KEARSIPAN") {
    fail(documentId, "Role Anda tidak berwenang memakai kategori tersebut.");
  }

  if (!canSetConfidentiality(user.role, input.confidentiality)) {
    fail(documentId, "Role Anda tidak boleh menetapkan tingkat kerahasiaan ini.");
  }

  if (category.requiresExpiry && !input.validUntil) {
    fail(documentId, `Kategori ${category.name} membutuhkan tanggal kedaluwarsa.`);
  }
  if (category.requiresValue && input.contractValue === null) {
    fail(documentId, `Kategori ${category.name} membutuhkan nilai kontrak.`);
  }

  const divisionId =
    user.role === "ADMIN_KEARSIPAN" ? input.divisionId : existing.divisionId;

  const division = await prisma.division.findUnique({ where: { id: divisionId } });
  if (!division) fail(documentId, "Divisi tidak ditemukan.");

  if (input.picUserId) {
    const pic = await prisma.user.findFirst({
      where: { id: input.picUserId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (!pic) fail(documentId, "PIC yang dipilih tidak valid.");
  }

  const requestContext = await getRequestContext();

  try {
    await prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id: documentId },
        data: {
          docNumber: input.docNumber,
          title: input.title,
          categoryId: category.id,
          divisionId: division.id,
          confidentiality: input.confidentiality,
          docDate: input.docDate,
          validFrom: input.validFrom,
          validUntil: input.validUntil,
          contractValue: input.contractValue,
          picUserId: input.picUserId,
          notes: input.notes,
        },
      });

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "DOCUMENT_UPDATED",
          entityType: "DOCUMENT",
          entityId: documentId,
          description: `Memperbarui metadata ${input.docNumber}`,
          metadata: {
            before: {
              docNumber: existing.docNumber,
              title: existing.title,
              confidentiality: existing.confidentiality,
              validUntil: existing.validUntil?.toISOString() ?? null,
            },
            after: {
              docNumber: input.docNumber,
              title: input.title,
              confidentiality: input.confidentiality,
              validUntil: input.validUntil?.toISOString() ?? null,
            },
          },
          ...requestContext,
        },
        tx,
      );
    });
  } catch {
    fail(documentId, "Nomor dokumen mungkin sudah dipakai dokumen lain.");
  }

  revalidatePath("/documents");
  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/dashboard");
  redirect(`/documents/${documentId}?updated=1`);
}

export async function deleteDocumentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (user.role !== "ADMIN_KEARSIPAN") {
    redirect("/forbidden");
  }

  const documentId = String(formData.get("id") ?? "");
  const existing = await prisma.document.findFirst({
    where: { id: documentId, deletedAt: null },
    select: { id: true, docNumber: true, title: true },
  });

  if (!existing) redirect("/documents?error=Dokumen%20tidak%20ditemukan");

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.document.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), deletedById: user.id },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "DOCUMENT_DELETED",
        entityType: "DOCUMENT",
        entityId: existing.id,
        description: `Menghapus (soft delete) ${existing.docNumber} — ${existing.title}`,
        metadata: { docNumber: existing.docNumber },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/documents");
  revalidatePath("/dashboard");
  redirect("/documents?deleted=1");
}

/**
 * Verifikasi ulang checksum versi aktif terhadap byte file di penyimpanan.
 * Hasil (VALID/INVALID) disimpan dan diaudit; tidak pernah menimpa hash asli.
 */
export async function verifyDocumentHashAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!can(user.role, "document.verify")) redirect("/forbidden");

  const documentId = String(formData.get("id") ?? "");
  if (!documentId) redirect("/documents");

  const document = await prisma.document.findFirst({
    where: { id: documentId, deletedAt: null },
    include: {
      versions: {
        where: { isCurrent: true },
        take: 1,
        include: { hashes: { take: 1 } },
      },
    },
  });

  if (!document) redirect("/documents?error=Dokumen%20tidak%20ditemukan");
  const version = document.versions[0];
  if (!version) redirect(`/documents/${documentId}?error=Dokumen%20belum%20memiliki%20berkas`);

  let status: "VALID" | "INVALID" = "INVALID";
  let reason = "";
  try {
    const data = await readStoredFile(version.filePath);
    const actual = sha256(data);
    if (actual === version.checksumSha256) {
      status = "VALID";
    } else {
      reason = "Checksum byte file berbeda dari catatan saat diarsipkan";
    }
  } catch {
    reason = "Berkas tidak ditemukan di penyimpanan";
  }

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    const hash = version.hashes[0];
    if (hash) {
      await tx.documentHash.update({
        where: { id: hash.id },
        data: { verifyStatus: status, verifiedAt: new Date(), verifiedById: user.id },
      });
    }

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "HASH_VERIFIED",
        entityType: "DOCUMENT",
        entityId: document.id,
        description: `Verifikasi ulang checksum ${document.docNumber} v${version.versionNo}: ${status}`,
        metadata: { versionId: version.id, status, reason: reason || null },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath(`/documents/${documentId}`);
  redirect(`/documents/${documentId}?verified=${status.toLowerCase()}`);
}


/** Jadikan versi lama sebagai versi aktif (tanpa menimpa berkas apa pun). */
export async function restoreDocumentVersionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const documentId = String(formData.get("id") ?? "");
  const versionId = String(formData.get("versionId") ?? "");
  if (!documentId || !versionId) redirect("/documents");

  const document = await prisma.document.findFirst({
    where: { id: documentId, deletedAt: null },
    include: { versions: { where: { id: versionId } } },
  });
  if (!document) redirect("/documents?error=Dokumen%20tidak%20ditemukan");

  if (!canEditDocument(user.role, user.id, user.divisionId, document)) {
    redirect("/forbidden");
  }

  const version = document.versions[0];
  if (!version) redirect(`/documents/${documentId}?error=Versi%20tidak%20ditemukan`);
  if (version.isCurrent) {
    redirect(`/documents/${documentId}?error=Versi%20tersebut%20sudah%20aktif`);
  }

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.documentVersion.updateMany({
      where: { documentId },
      data: { isCurrent: false },
    });
    await tx.documentVersion.update({
      where: { id: versionId },
      data: { isCurrent: true },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "DOCUMENT_VERSION_RESTORED",
        entityType: "DOCUMENT",
        entityId: documentId,
        description: `Menjadikan versi v${version.versionNo} sebagai versi aktif ${document.docNumber}`,
        metadata: { versionId, versionNo: version.versionNo },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath(`/documents/${documentId}`);
  redirect(`/documents/${documentId}?restored=${version.versionNo}`);
}
