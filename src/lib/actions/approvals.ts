"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole, requireUser } from "@/lib/auth/session";
import { canEditDocument } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export async function submitForApprovalAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const documentId = String(formData.get("id") ?? "");
  if (!documentId) redirect("/documents");

  const document = await prisma.document.findFirst({
    where: { AND: [{ id: documentId }, documentScopeFor(user)] },
    include: {
      versions: { where: { isCurrent: true }, take: 1, select: { id: true, versionNo: true } },
      approvals: {
        where: { status: { in: ["PENDING_VERIFICATION", "APPROVED"] } },
        take: 1,
        select: { id: true },
      },
    },
  });

  if (!document) redirect("/documents?error=Dokumen%20tidak%20ditemukan");
  if (!canEditDocument(user.role, user.id, user.divisionId, document)) {
    redirect(`/documents/${documentId}?error=Role%20Anda%20tidak%20berwenang%20mengajukan%20verifikasi`);
  }
  if (!["DRAFT", "REJECTED"].includes(document.status)) {
    redirect(`/documents/${documentId}?error=Dokumen%20tidak%20dalam%20status%20draft/ditolak`);
  }
  const version = document.versions[0];
  if (!version) {
    redirect(`/documents/${documentId}?error=Dokumen%20belum%20memiliki%20berkas%20digital`);
  }
  if (document.approvals.length > 0) {
    redirect(`/documents/${documentId}?error=Sudah%20ada%20pengajuan%20verifikasi%20aktif`);
  }

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    const workflow = await tx.approvalWorkflow.create({
      data: {
        documentId: document.id,
        versionId: version.id,
        status: "PENDING_VERIFICATION",
        submittedById: user.id,
      },
    });

    await tx.approvalHistory.create({
      data: {
        workflowId: workflow.id,
        step: 1,
        action: "SUBMITTED",
        actorId: user.id,
        note: `Diajukan untuk verifikasi versi v${version.versionNo}`,
      },
    });

    await tx.document.update({
      where: { id: document.id },
      data: { status: "PENDING_VERIFICATION" },
    });

    const admins = await tx.user.findMany({
      where: { deletedAt: null, isActive: true, role: { code: "ADMIN_KEARSIPAN" } },
      select: { id: true },
    });
    if (admins.length > 0) {
      await tx.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          type: "DOCUMENT_PENDING_VERIFICATION" as const,
          title: "Dokumen menunggu verifikasi",
          message: `${document.docNumber} diajukan verifikasi oleh ${user.name}.`,
          entityType: "DOCUMENT",
          entityId: document.id,
        })),
      });
    }

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "DOCUMENT_SUBMITTED",
        entityType: "DOCUMENT",
        entityId: document.id,
        description: `Mengajukan verifikasi ${document.docNumber} v${version.versionNo}`,
        metadata: { workflowId: workflow.id, versionId: version.id },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/approvals");
  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/notifications");
  redirect(`/documents/${documentId}?submitted=1`);
}

export async function decideApprovalAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);
  const workflowId = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 1000);

  if (!workflowId || !["APPROVE", "REJECT"].includes(decision)) {
    redirect("/approvals?error=Keputusan%20tidak%20valid");
  }

  const workflow = await prisma.approvalWorkflow.findUnique({
    where: { id: workflowId },
    include: {
      document: { select: { id: true, docNumber: true, uploaderId: true, status: true } },
      version: { select: { versionNo: true } },
    },
  });
  if (!workflow) redirect("/approvals?error=Pengajuan%20verifikasi%20tidak%20ditemukan");

  if (workflow.status !== "PENDING_VERIFICATION") {
    redirect("/approvals?error=Pengajuan%20sudah%20diputuskan");
  }

  const approved = decision === "APPROVE";
  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.approvalWorkflow.update({
      where: { id: workflow.id },
      data: {
        status: approved ? "APPROVED" : "REJECTED",
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote: note || null,
      },
    });

    await tx.approvalHistory.create({
      data: {
        workflowId: workflow.id,
        step: 1,
        action: approved ? "APPROVED" : "REJECTED",
        actorId: user.id,
        note: note || null,
      },
    });

    await tx.document.update({
      where: { id: workflow.documentId },
      data: { status: approved ? "APPROVED" : "REJECTED" },
    });

    await tx.notification.create({
      data: {
        userId: workflow.document.uploaderId,
        type: "DOCUMENT_CHANGED",
        title: approved ? "Dokumen disetujui" : "Dokumen ditolak",
        message: `${workflow.document.docNumber} ${approved ? "diverifikasi dan disetujui" : "ditolak"}${note ? `: ${note}` : "."}`,
        entityType: "DOCUMENT",
        entityId: workflow.documentId,
      },
    });

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: approved ? "DOCUMENT_VERIFIED" : "DOCUMENT_REJECTED",
        entityType: "DOCUMENT",
        entityId: workflow.documentId,
        description: `${approved ? "Menyetujui" : "Menolak"} ${workflow.document.docNumber} v${workflow.version.versionNo}`,
        metadata: { workflowId: workflow.id, note: note || null },
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/approvals");
  revalidatePath(`/documents/${workflow.documentId}`);
  revalidatePath("/notifications");
  redirect(`/approvals?decided=${approved ? "approved" : "rejected"}`);
}

export async function archiveDocumentAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN"]);
  const documentId = String(formData.get("id") ?? "");
  if (!documentId) redirect("/documents");

  const document = await prisma.document.findFirst({
    where: { id: documentId, deletedAt: null },
    include: {
      approvals: { orderBy: { submittedAt: "desc" }, take: 1, select: { id: true, status: true } },
    },
  });
  if (!document) redirect("/documents?error=Dokumen%20tidak%20ditemukan");
  if (document.status !== "APPROVED") {
    redirect(`/documents/${documentId}?error=Hanya%20dokumen%20disetujui%20yang%20dapat%20diarsipkan`);
  }

  const requestContext = await getRequestContext();

  await prisma.$transaction(async (tx) => {
    await tx.document.update({ where: { id: documentId }, data: { status: "ARCHIVED" } });

    const workflow = document.approvals[0];
    if (workflow) {
      await tx.approvalWorkflow.update({
        where: { id: workflow.id },
        data: { status: "ARCHIVED" },
      });
      await tx.approvalHistory.create({
        data: {
          workflowId: workflow.id,
          step: 2,
          action: "ARCHIVED",
          actorId: user.id,
          note: "Dokumen ditetapkan sebagai arsip resmi",
        },
      });
    }

    await writeAuditLog(
      {
        actorId: user.id,
        actorLabel: user.email,
        action: "DOCUMENT_ARCHIVED",
        entityType: "DOCUMENT",
        entityId: documentId,
        description: `Mengarsipkan ${document.docNumber} sebagai arsip resmi`,
        metadata: {},
        ...requestContext,
      },
      tx,
    );
  });

  revalidatePath("/approvals");
  revalidatePath(`/documents/${documentId}`);
  redirect(`/documents/${documentId}?archived=1`);
}
