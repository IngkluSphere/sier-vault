import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { canEditDocument } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { VersionUploadForm } from "@/components/documents/version-upload-form";

export const metadata = { title: "Tambah Versi Dokumen" };
export const dynamic = "force-dynamic";

export default async function NewVersionPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const document = await prisma.document.findFirst({
    where: { AND: [{ id }, documentScopeFor(user)] },
    include: {
      versions: { orderBy: { versionNo: "desc" }, take: 1, select: { versionNo: true } },
    },
  });

  if (!document) notFound();
  if (!canEditDocument(user.role, user.id, user.divisionId, document)) {
    redirect("/forbidden");
  }

  const currentVersionNo = document.versions[0]?.versionNo ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3">
        <Link
          href={`/documents/${document.id}`}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke detail dokumen
        </Link>
      </div>

      <PageHeader
        title="Tambah Versi Dokumen"
        description={`${document.docNumber} · ${document.title}`}
        actions={
          <Link
            href={`/documents/${document.id}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Batal
          </Link>
        }
      />

      <Alert tone="info" title="Versi lama tidak ditimpa" className="mb-4">
        Setiap versi menyimpan berkas, checksum SHA-256, dan metadata sendiri. Versi baru otomatis
        menjadi versi aktif; versi lama tetap dapat dipratinjau/diunduh sesuai kewenangan.
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle>Berkas versi baru</CardTitle>
          <CardDescription>
            Versi saat ini: v{currentVersionNo || "-"}. Setelah tersimpan, dokumen perlu diverifikasi
            ulang bila statusnya berubah.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <VersionUploadForm documentId={document.id} currentVersionNo={currentVersionNo} />
        </CardContent>
      </Card>
    </div>
  );
}
