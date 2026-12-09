import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";

export const dynamic = "force-dynamic";

/**
 * Resolusi QR: kode → entitas. Kewenangan tetap diperiksa di sini dan di
 * halaman tujuan, sehingga QR yang bocor tidak membuka dokumen terlarang.
 */
export default async function ScanResolvePage({ params }: { params: Promise<{ code: string }> }) {
  const user = await requireUser();
  const { code } = await params;

  const qr = await prisma.qrCode.findUnique({
    where: { code: decodeURIComponent(code) },
    select: { entityType: true, entityId: true },
  });

  if (!qr) notFound();

  if (qr.entityType === "PHYSICAL_ARCHIVE") {
    const archive = await prisma.physicalArchive.findFirst({
      where: { AND: [{ id: qr.entityId }, { deletedAt: null }, { document: documentScopeFor(user) }] },
      select: { id: true },
    });
    if (!archive) notFound();
    redirect(`/physical/${archive.id}`);
  }

  if (qr.entityType === "DOCUMENT") {
    const document = await prisma.document.findFirst({
      where: { AND: [{ id: qr.entityId }, documentScopeFor(user)] },
      select: { id: true },
    });
    if (!document) notFound();
    redirect(`/documents/${document.id}`);
  }

  notFound();
}
