"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { nextPhysicalCode } from "@/lib/services/archive";
import { writeAuditLog } from "@/lib/services/audit";
import {
  physicalMoveSchema,
  physicalRegisterSchema,
  physicalUpdateSchema,
} from "@/lib/validations/physical";
import { getRequestContext } from "@/lib/utils/request";

export async function registerPhysicalAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);

  const parsed = physicalRegisterSchema.safeParse({
    documentId: formData.get("documentId"),
    boxId: formData.get("boxId"),
    condition: formData.get("condition") ?? undefined,
    custodianUserId: formData.get("custodianUserId"),
    notes: formData.get("notes"),
  });

  if (!parsed.success) {
    redirect(`/physical/register?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Data tidak valid.")}`);
  }
  const input = parsed.data;

  const document = await prisma.document.findFirst({
    where: { id: input.documentId, deletedAt: null },
    select: { id: true, docNumber: true, title: true },
  });
  if (!document) redirect("/physical/register?error=Dokumen%20tidak%20ditemukan");

  if (input.boxId) {
    const box = await prisma.archiveBox.findFirst({
      where: { id: input.boxId, deletedAt: null },
      select: { id: true },
    });
    if (!box) redirect("/physical/register?error=Boks%20tidak%20ditemukan");
  }

  if (input.custodianUserId) {
    const custodian = await prisma.user.findFirst({
      where: { id: input.custodianUserId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (!custodian) redirect("/physical/register?error=Penanggung%20jawab%20tidak%20valid");
  }

  const existing = await prisma.physicalArchive.findUnique({
    where: { documentId: document.id },
    select: { id: true, deletedAt: true },
  });
  if (existing && existing.deletedAt === null) {
    redirect("/physical/register?error=Dokumen%20ini%20sudah%20memiliki%20arsip%20fisik");
  }

  const requestContext = await getRequestContext();
  let createdId = "";

  try {
    await prisma.$transaction(async (tx) => {
      if (input.boxId) {
        const box = await tx.archiveBox.findUnique({
          where: { id: input.boxId },
          include: { _count: { select: { archives: true } } },
        });
        if (box) {
          const active = await tx.physicalArchive.count({
            where: { boxId: box.id, deletedAt: null },
          });
          if (active >= box.capacity) {
            throw new Error(`Boks ${box.name} sudah penuh (kapasitas ${box.capacity}).`);
          }
        }
      }

      let archiveId: string;
      let physicalCode: string;

      if (existing) {
        // Arsip fisik pernah dihapus (soft delete): pulihkan catatan yang sama.
        const restored = await tx.physicalArchive.update({
          where: { id: existing.id },
          data: {
            deletedAt: null,
            boxId: input.boxId,
            condition: input.condition,
            availability: "STORED",
            custodianUserId: input.custodianUserId,
            notes: input.notes,
            lastCheckedAt: new Date(),
          },
        });
        archiveId = restored.id;
        physicalCode = restored.physicalCode;
      } else {
        physicalCode = await nextPhysicalCode(tx);
        const created = await tx.physicalArchive.create({
          data: {
            documentId: document.id,
            physicalCode,
            boxId: input.boxId,
            condition: input.condition,
            availability: "STORED",
            custodianUserId: input.custodianUserId,
            notes: input.notes,
            lastCheckedAt: new Date(),
          },
        });
        archiveId = created.id;
      }

      await tx.qrCode.upsert({
        where: { code: physicalCode },
        update: {},
        create: {
          code: physicalCode,
          entityType: "PHYSICAL_ARCHIVE",
          entityId: archiveId,
        },
      });

      await tx.documentMovement.create({
        data: {
          physicalArchiveId: archiveId,
          documentId: document.id,
          fromBoxId: null,
          toBoxId: input.boxId,
          movedById: user.id,
          reason: "RELOCATION",
          notes: existing ? "Registrasi ulang arsip fisik" : "Registrasi awal arsip fisik",
        },
      });

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "PHYSICAL_REGISTERED",
          entityType: "PHYSICAL_ARCHIVE",
          entityId: archiveId,
          description: `Mendaftarkan arsip fisik ${physicalCode} untuk ${document.docNumber}`,
          metadata: {
            documentId: document.id,
            boxId: input.boxId,
            condition: input.condition,
            restored: Boolean(existing),
          },
          ...requestContext,
        },
        tx,
      );

      createdId = archiveId;
    });
  } catch (error) {
    redirect(
      `/physical/register?error=${encodeURIComponent(error instanceof Error ? error.message : "Arsip fisik gagal didaftarkan.")}`,
    );
  }

  revalidatePath("/physical");
  redirect(`/physical/${createdId}?created=1`);
}

export async function updatePhysicalAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);

  const parsed = physicalUpdateSchema.safeParse({
    id: formData.get("id"),
    boxId: formData.get("boxId"),
    condition: formData.get("condition"),
    availability: formData.get("availability"),
    custodianUserId: formData.get("custodianUserId"),
    notes: formData.get("notes"),
  });

  if (!parsed.success) {
    redirect(`/physical?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Data tidak valid.")}`);
  }
  const input = parsed.data;

  const existing = await prisma.physicalArchive.findFirst({
    where: { id: input.id, deletedAt: null },
    include: { document: { select: { docNumber: true } } },
  });
  if (!existing) redirect("/physical?error=Arsip%20fisik%20tidak%20ditemukan");

  if (existing.availability === "BORROWED") {
    redirect(`/physical/${existing.id}?error=Arsip%20sedang%20dipinjam`);
  }

  if (input.custodianUserId) {
    const custodian = await prisma.user.findFirst({
      where: { id: input.custodianUserId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (!custodian) redirect(`/physical/${existing.id}?error=Penanggung%20jawab%20tidak%20valid`);
  }

  const requestContext = await getRequestContext();
  const moved = existing.boxId !== input.boxId;

  try {
    await prisma.$transaction(async (tx) => {
      if (moved && input.boxId) {
        const box = await tx.archiveBox.findUnique({
          where: { id: input.boxId },
          include: { _count: { select: { archives: true } } },
        });
        if (box) {
          const active = await tx.physicalArchive.count({
            where: { boxId: box.id, deletedAt: null, id: { not: existing.id } },
          });
          if (active >= box.capacity) {
            throw new Error(`Boks ${box.name} sudah penuh (kapasitas ${box.capacity}).`);
          }
        }
      }

      await tx.physicalArchive.update({
        where: { id: existing.id },
        data: {
          boxId: input.boxId,
          condition: input.condition,
          availability: input.availability,
          custodianUserId: input.custodianUserId,
          notes: input.notes,
          lastCheckedAt: new Date(),
        },
      });

      if (moved) {
        await tx.documentMovement.create({
          data: {
            physicalArchiveId: existing.id,
            documentId: existing.documentId,
            fromBoxId: existing.boxId,
            toBoxId: input.boxId,
            movedById: user.id,
            reason: "RELOCATION",
            notes: "Pemindahan boks melalui halaman arsip fisik",
          },
        });
      }

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "PHYSICAL_CONDITION_UPDATED",
          entityType: "PHYSICAL_ARCHIVE",
          entityId: existing.id,
          description: `Memperbarui arsip fisik ${existing.physicalCode}`,
          metadata: {
            before: {
              boxId: existing.boxId,
              condition: existing.condition,
              availability: existing.availability,
            },
            after: {
              boxId: input.boxId,
              condition: input.condition,
              availability: input.availability,
            },
          },
          ...requestContext,
        },
        tx,
      );

      if (moved) {
        await writeAuditLog(
          {
            actorId: user.id,
            actorLabel: user.email,
            action: "PHYSICAL_MOVED",
            entityType: "PHYSICAL_ARCHIVE",
            entityId: existing.id,
            description: `Memindahkan ${existing.physicalCode} ke boks lain`,
            metadata: { fromBoxId: existing.boxId, toBoxId: input.boxId },
            ...requestContext,
          },
          tx,
        );
      }
    });
  } catch (error) {
    redirect(
      `/physical/${existing.id}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal memperbarui arsip.")}`,
    );
  }

  revalidatePath("/physical");
  revalidatePath(`/physical/${existing.id}`);
  redirect(`/physical/${existing.id}?updated=1`);
}

export async function movePhysicalAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);

  const parsed = physicalMoveSchema.safeParse({
    id: formData.get("id"),
    toBoxId: formData.get("toBoxId"),
    reason: formData.get("reason"),
    notes: formData.get("notes"),
  });

  if (!parsed.success) {
    redirect(`/physical?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Data tidak valid.")}`);
  }
  const input = parsed.data;

  const existing = await prisma.physicalArchive.findFirst({
    where: { id: input.id, deletedAt: null },
  });
  if (!existing) redirect("/physical?error=Arsip%20fisik%20tidak%20ditemukan");

  const requestContext = await getRequestContext();

  try {
    await prisma.$transaction(async (tx) => {
      const box = await tx.archiveBox.findFirst({
        where: { id: input.toBoxId, deletedAt: null },
      });
      if (!box) throw new Error("Boks tujuan tidak ditemukan.");
      if (existing.boxId === box.id) throw new Error("Arsip sudah berada di boks tersebut.");

      const active = await tx.physicalArchive.count({
        where: { boxId: box.id, deletedAt: null, id: { not: existing.id } },
      });
      if (active >= box.capacity) {
        throw new Error(`Boks ${box.name} sudah penuh (kapasitas ${box.capacity}).`);
      }

      await tx.physicalArchive.update({
        where: { id: existing.id },
        data: { boxId: box.id, availability: "STORED", lastCheckedAt: new Date() },
      });

      await tx.documentMovement.create({
        data: {
          physicalArchiveId: existing.id,
          documentId: existing.documentId,
          fromBoxId: existing.boxId,
          toBoxId: box.id,
          movedById: user.id,
          reason: input.reason,
          notes: input.notes,
        },
      });

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "PHYSICAL_MOVED",
          entityType: "PHYSICAL_ARCHIVE",
          entityId: existing.id,
          description: `Memindahkan ${existing.physicalCode} ke ${box.name}`,
          metadata: { fromBoxId: existing.boxId, toBoxId: box.id, reason: input.reason },
          ...requestContext,
        },
        tx,
      );
    });
  } catch (error) {
    redirect(
      `/physical/${existing.id}?error=${encodeURIComponent(error instanceof Error ? error.message : "Gagal memindahkan arsip.")}`,
    );
  }

  revalidatePath("/physical");
  revalidatePath(`/physical/${existing.id}`);
  redirect(`/physical/${existing.id}?moved=1`);
}

export async function deletePhysicalAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN"]);
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/physical");

  const existing = await prisma.physicalArchive.findFirst({
    where: { id, deletedAt: null },
    include: {
      borrows: {
        where: { status: { in: ["SUBMITTED", "APPROVED", "HANDED_OVER", "OVERDUE"] } },
        select: { id: true },
      },
    },
  });
  if (!existing) redirect("/physical?error=Arsip%20fisik%20tidak%20ditemukan");

  if (existing.availability === "BORROWED" || existing.borrows.length > 0) {
    redirect(`/physical/${id}?error=Arsip%20masih%20terikat%20peminjaman%20aktif`);
  }

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.physicalArchive.update({ where: { id }, data: { deletedAt: new Date() } });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "PHYSICAL_DELETED",
        entityType: "PHYSICAL_ARCHIVE",
        entityId: id,
        description: `Menghapus arsip fisik ${existing.physicalCode} (soft delete)`,
        metadata: { documentId: existing.documentId },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/physical");
  redirect("/physical?deleted=1");
}
