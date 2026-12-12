"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { ACTIVE_BORROW_STATUSES, nextBorrowNumber } from "@/lib/services/archive";
import { writeAuditLog } from "@/lib/services/audit";
import { createViewerToken, viewerUrlFor } from "@/lib/services/viewer-token";
import {
  borrowDecisionSchema,
  borrowHandoverSchema,
  borrowRequestSchema,
  borrowReturnSchema,
} from "@/lib/validations/borrow";
import { getRequestContext } from "@/lib/utils/request";

export async function submitBorrowAction(formData: FormData): Promise<void> {
  const user = await requireUser();

  const parsed = borrowRequestSchema.safeParse({
    physicalArchiveId: formData.get("physicalArchiveId"),
    purpose: formData.get("purpose"),
    requestedFrom: formData.get("requestedFrom"),
    requestedUntil: formData.get("requestedUntil"),
  });

  if (!parsed.success) {
    const fallback = String(formData.get("physicalArchiveId") ?? "");
    redirect(
      `/borrowings/new?physicalId=${encodeURIComponent(fallback)}&error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "Data tidak valid.")}`,
    );
  }
  const input = parsed.data;

  const physical = await prisma.physicalArchive.findFirst({
    where: { id: input.physicalArchiveId, deletedAt: null },
    include: { document: { select: { id: true, docNumber: true, title: true } } },
  });
  if (!physical) redirect("/physical?error=Arsip%20fisik%20tidak%20ditemukan");

  const scoped = await prisma.document.findFirst({
    where: { AND: [{ id: physical.documentId }, documentScopeFor(user)] },
    select: { id: true },
  });
  if (!scoped) {
    redirect(`/borrowings/new?physicalId=${physical.id}&error=Anda%20tidak%20memiliki%20akses%20ke%20dokumen%20ini`);
  }

  if (!user.divisionId) {
    redirect(`/borrowings/new?physicalId=${physical.id}&error=Akun%20Anda%20belum%20memiliki%20divisi`);
  }

  if (physical.availability !== "STORED") {
    redirect(`/borrowings/new?physicalId=${physical.id}&error=Dokumen%20asli%20tidak%20tersedia%20di boks`);
  }

  const activeRequest = await prisma.borrowRequest.findFirst({
    where: {
      physicalArchiveId: physical.id,
      status: { in: [...ACTIVE_BORROW_STATUSES] },
    },
    select: { id: true },
  });
  if (activeRequest) {
    redirect(`/borrowings/new?physicalId=${physical.id}&error=Sudah%20ada%20pengajuan%20aktif%20untuk%20dokumen%20ini`);
  }

  const requestContext = await getRequestContext();
  let createdId = "";

  await prisma.$transaction(async (tx) => {
    const requestNo = await nextBorrowNumber(tx);

    const request = await tx.borrowRequest.create({
      data: {
        requestNo,
        documentId: physical.documentId,
        physicalArchiveId: physical.id,
        requesterId: user.id,
        divisionId: user.divisionId!,
        purpose: input.purpose,
        requestedFrom: input.requestedFrom,
        requestedUntil: input.requestedUntil,
        status: "SUBMITTED",
      },
    });

    const admins = await tx.user.findMany({
      where: { deletedAt: null, isActive: true, role: { code: "ADMIN_KEARSIPAN" } },
      select: { id: true },
    });

    if (admins.length > 0) {
      await tx.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: "BORROW_SUBMITTED" as const,
          title: "Pengajuan peminjaman baru",
          message: `${user.name} mengajukan peminjaman ${physical.document.docNumber} (${requestNo}).`,
          entityType: "BORROW_REQUEST",
          entityId: request.id,
        })),
      });
    }

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "BORROW_REQUESTED",
        entityType: "BORROW_REQUEST",
        entityId: request.id,
        description: `Mengajukan peminjaman ${physical.document.docNumber} (${requestNo})`,
        metadata: {
          documentId: physical.documentId,
          physicalArchiveId: physical.id,
          requestedFrom: input.requestedFrom.toISOString(),
          requestedUntil: input.requestedUntil.toISOString(),
        },
        ...requestContext,
      },
      tx,
    );

    createdId = request.id;
  });

  revalidatePath("/borrowings");
  revalidatePath("/notifications");
  redirect(`/borrowings/${createdId}?submitted=1`);
}

export async function decideBorrowAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);

  const parsed = borrowDecisionSchema.safeParse({
    id: formData.get("id"),
    decision: formData.get("decision"),
    note: formData.get("note"),
  });
  if (!parsed.success) redirect("/borrowings?error=Data%20keputusan%20tidak%20valid");
  const input = parsed.data;

  const request = await prisma.borrowRequest.findUnique({
    where: { id: input.id },
    include: {
      requester: { select: { id: true } },
      document: { select: { docNumber: true } },
      physicalArchive: { select: { physicalCode: true } },
    },
  });
  if (!request) redirect("/borrowings?error=Pengajuan%20tidak%20ditemukan");

  if (request.status !== "SUBMITTED") {
    redirect(`/borrowings/${request.id}?error=Pengajuan%20sudah%20diproses`);
  }

  const approved = input.decision === "APPROVE";
  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.borrowRequest.update({
      where: { id: request.id },
      data: {
        status: approved ? "APPROVED" : "REJECTED",
        reviewedById: user.id,
        reviewedAt: new Date(),
        reviewNote: input.note,
      },
    });

    await tx.notification.create({
      data: {
        userId: request.requesterId,
        type: "BORROW_APPROVED",
        title: approved ? "Peminjaman disetujui" : "Peminjaman ditolak",
        message: approved
          ? `Pengajuan ${request.requestNo} untuk ${request.document.docNumber} disetujui. Menunggu serah terima dokumen asli.`
          : `Pengajuan ${request.requestNo} untuk ${request.document.docNumber} ditolak.${input.note ? ` Catatan: ${input.note}` : ""}`,
        entityType: "BORROW_REQUEST",
        entityId: request.id,
      },
    });

    if (approved) {
      // Token bertanda tangan untuk membuka lokasi boks di viewer 3D.
      let viewerMessage = `Visualisasi 3D lokasi boks ${request.physicalArchive.physicalCode} dapat dibuka dari halaman peminjaman.`;
      try {
        const token = createViewerToken(request.physicalArchive.physicalCode);
        const viewerUrl = viewerUrlFor(request.physicalArchive.physicalCode, token);
        if (viewerUrl) {
          viewerMessage = `Lokasi boks ${request.physicalArchive.physicalCode} dalam 3D (tautan berlaku 8 jam): ${viewerUrl}`;
        }
      } catch {
        // Kunci viewer belum diatur: notifikasi tetap dibuat tanpa tautan.
      }

      await tx.notification.create({
        data: {
          userId: request.requesterId,
          type: "BORROW_APPROVED",
          title: "Akses visualisasi 3D",
          message: viewerMessage,
          entityType: "ARCHIVE_VIEWER",
          entityId: request.physicalArchive.physicalCode,
        },
      });
    }

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: approved ? "BORROW_APPROVED" : "BORROW_REJECTED",
        entityType: "BORROW_REQUEST",
        entityId: request.id,
        description: `${approved ? "Menyetujui" : "Menolak"} peminjaman ${request.requestNo}`,
        metadata: { note: input.note },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/borrowings");
  revalidatePath(`/borrowings/${request.id}`);
  revalidatePath("/notifications");
  redirect(`/borrowings/${request.id}?decided=1`);
}

export async function handoverBorrowAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);

  const parsed = borrowHandoverSchema.safeParse({
    id: formData.get("id"),
    dueAt: formData.get("dueAt"),
  });
  if (!parsed.success) redirect("/borrowings?error=Tanggal%20batas%20pengembalian%20tidak%20valid");
  const input = parsed.data;

  const request = await prisma.borrowRequest.findUnique({
    where: { id: input.id },
    include: {
      requester: { select: { id: true } },
      document: { select: { docNumber: true } },
      physicalArchive: { select: { id: true, physicalCode: true } },
      record: true,
    },
  });
  if (!request) redirect("/borrowings?error=Pengajuan%20tidak%20ditemukan");

  if (request.status !== "APPROVED") {
    redirect(`/borrowings/${request.id}?error=Hanya%20pengajuan%20disetujui%20yang%20dapat%20diserahterimakan`);
  }
  if (request.record) {
    redirect(`/borrowings/${request.id}?error=Serah%20terima%20sudah%20pernah%20dicatat`);
  }

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.borrowRecord.create({
      data: {
        borrowRequestId: request.id,
        handoverById: user.id,
        handoverAt: new Date(),
        dueAt: input.dueAt,
      },
    });

    await tx.borrowRequest.update({
      where: { id: request.id },
      data: { status: "HANDED_OVER" },
    });

    await tx.physicalArchive.update({
      where: { id: request.physicalArchive.id },
      data: { availability: "BORROWED" },
    });

    await tx.notification.create({
      data: {
        userId: request.requesterId,
        type: "BORROW_DUE_REMINDER",
        title: "Dokumen asli telah diserahkan",
        message: `${request.document.docNumber} telah diserahkan. Batas pengembalian ${input.dueAt.toLocaleDateString("id-ID")}.`,
        entityType: "BORROW_REQUEST",
        entityId: request.id,
      },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "BORROW_HANDED_OVER",
        entityType: "BORROW_REQUEST",
        entityId: request.id,
        description: `Menyerahkan dokumen asli ${request.document.docNumber} (${request.requestNo})`,
        metadata: { dueAt: input.dueAt.toISOString(), physicalArchiveId: request.physicalArchive.id },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/borrowings");
  revalidatePath(`/borrowings/${request.id}`);
  revalidatePath("/physical");
  revalidatePath("/notifications");
  redirect(`/borrowings/${request.id}?handedOver=1`);
}

export async function returnBorrowAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);

  const parsed = borrowReturnSchema.safeParse({
    id: formData.get("id"),
    condition: formData.get("condition"),
    note: formData.get("note"),
  });
  if (!parsed.success) redirect("/borrowings?error=Data%20pengembalian%20tidak%20valid");
  const input = parsed.data;

  const request = await prisma.borrowRequest.findUnique({
    where: { id: input.id },
    include: {
      requester: { select: { id: true } },
      document: { select: { docNumber: true } },
      physicalArchive: { select: { id: true } },
      record: true,
    },
  });
  if (!request) redirect("/borrowings?error=Pengajuan%20tidak%20ditemukan");

  if (!request.record || !["HANDED_OVER", "OVERDUE"].includes(request.status)) {
    redirect(`/borrowings/${request.id}?error=Pengajuan%20belum%20dalam%20status%20dipinjam`);
  }

  const now = new Date();
  const overdue = request.record.dueAt.getTime() < now.getTime();
  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.borrowRecord.update({
      where: { borrowRequestId: request.id },
      data: {
        returnedAt: now,
        receivedById: user.id,
        returnCondition: input.condition,
        conditionNote: input.note,
        overdueFlag: overdue,
      },
    });

    await tx.borrowRequest.update({
      where: { id: request.id },
      data: { status: "RETURNED" },
    });

    await tx.physicalArchive.update({
      where: { id: request.physicalArchive.id },
      data: {
        availability: input.condition === "BAIK" ? "STORED" : "DAMAGED",
        condition: input.condition,
        lastCheckedAt: now,
      },
    });

    await tx.notification.create({
      data: {
        userId: request.requesterId,
        type: "BORROW_RETURNED",
        title: "Dokumen telah dikembalikan",
        message: `${request.document.docNumber} sudah diterima kembali oleh Admin Kearsipan.`,
        entityType: "BORROW_REQUEST",
        entityId: request.id,
      },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "BORROW_RETURNED",
        entityType: "BORROW_REQUEST",
        entityId: request.id,
        description: `Menerima pengembalian ${request.document.docNumber} (${request.requestNo})`,
        metadata: {
          condition: input.condition,
          overdue,
          note: input.note,
        },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/borrowings");
  revalidatePath(`/borrowings/${request.id}`);
  revalidatePath("/physical");
  redirect(`/borrowings/${request.id}?returned=1`);
}

export async function cancelBorrowAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/borrowings");

  const request = await prisma.borrowRequest.findUnique({ where: { id } });
  if (!request) redirect("/borrowings?error=Pengajuan%20tidak%20ditemukan");

  const isOwner = request.requesterId === user.id;
  const canManage = ["ADMIN_KEARSIPAN", "MANAGER"].includes(user.role);
  if (!isOwner && !canManage) redirect("/forbidden");

  if (!["SUBMITTED", "APPROVED"].includes(request.status)) {
    redirect(`/borrowings/${id}?error=Pengajuan%20tidak%20dapat%20dibatalkan%20pada%20status%20ini`);
  }

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.borrowRequest.update({ where: { id }, data: { status: "CANCELLED" } });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "BORROW_CANCELLED",
        entityType: "BORROW_REQUEST",
        entityId: id,
        description: `Membatalkan pengajuan peminjaman ${request.requestNo}`,
        metadata: {},
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/borrowings");
  redirect(`/borrowings/${id}?cancelled=1`);
}


export async function extendBorrowAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);
  const id = String(formData.get("id") ?? "");
  const dueAtRaw = String(formData.get("dueAt") ?? "").trim();

  if (!id || !dueAtRaw) redirect("/borrowings?error=Tanggal%20perpanjangan%20wajib%20diisi");

  const dueAt = new Date(`${dueAtRaw}T00:00:00`);
  if (Number.isNaN(dueAt.getTime())) {
    redirect("/borrowings?error=Tanggal%20perpanjangan%20tidak%20valid");
  }

  const request = await prisma.borrowRequest.findUnique({
    where: { id },
    include: {
      record: true,
      requester: { select: { id: true } },
      document: { select: { docNumber: true } },
    },
  });

  if (!request) redirect("/borrowings?error=Pengajuan%20tidak%20ditemukan");
  if (!request.record || request.record.returnedAt) {
    redirect(`/borrowings/${id}?error=Dokumen%20belum%20dipinjam%20atau%20sudah%20dikembalikan`);
  }
  if (dueAt.getTime() <= request.record.dueAt.getTime()) {
    redirect(`/borrowings/${id}?error=Batas%20baru%20harus%20setelah%20batas%20sekarang`);
  }

  const previousDue = request.record.dueAt;
  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.borrowRecord.update({
      where: { borrowRequestId: id },
      data: { dueAt },
    });

    await tx.notification.create({
      data: {
        userId: request.requester.id,
        type: "BORROW_DUE_REMINDER",
        title: "Batas pengembalian diperpanjang",
        message: `${request.document.docNumber}: batas pengembalian menjadi ${dueAt.toLocaleDateString("id-ID")}.`,
        entityType: "BORROW_REQUEST",
        entityId: id,
      },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "BORROW_EXTENDED",
        entityType: "BORROW_REQUEST",
        entityId: id,
        description: `Memperpanjang peminjaman ${request.requestNo ?? request.document.docNumber}`,
        metadata: { from: previousDue.toISOString(), to: dueAt.toISOString() },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/borrowings");
  revalidatePath(`/borrowings/${id}`);
  revalidatePath("/notifications");
  redirect(`/borrowings/${id}?extended=1`);
}
