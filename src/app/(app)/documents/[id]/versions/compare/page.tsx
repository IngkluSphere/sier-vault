import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowLeftRight, ScanText } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { formatDateTime, formatFileSize, toNumber } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Bandingkan Versi" };
export const dynamic = "force-dynamic";

export default async function CompareVersionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ left?: string; right?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;

  const document = await prisma.document.findFirst({
    where: { AND: [{ id }, documentScopeFor(user)] },
    include: {
      versions: {
        orderBy: { versionNo: "desc" },
        include: { uploadedBy: { select: { name: true } } },
      },
    },
  });

  if (!document) notFound();

  const versions = document.versions;

  if (versions.length < 2) {
    return (
      <div className="mx-auto max-w-4xl">
        <PageHeader title="Bandingkan Versi" description={document.docNumber} />
        <Card>
          <CardContent className="py-10 text-center text-[12.5px] text-muted">
            Dokumen ini baru memiliki {versions.length} versi - belum ada yang bisa dibandingkan.
            <div className="mt-3">
              <Link
                href={`/documents/${document.id}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <ArrowLeft /> Kembali
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const current = versions.find((version) => version.isCurrent) ?? versions[0];
  const left = versions.find((version) => version.id === query.left) ?? current;
  const right =
    versions.find((version) => version.id === query.right) ??
    versions.find((version) => version.id !== left.id)!;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-3">
        <Link
          href={`/documents/${document.id}`}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke dokumen
        </Link>
      </div>

      <PageHeader
        title="Bandingkan Versi"
        description={`${document.docNumber} · ${document.title}`}
        actions={
          <Link
            href={`/documents/${document.id}/versions/compare?left=${right.id}&right=${left.id}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeftRight /> Tukar posisi
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {[left, right].map((version, index) => (
          <Card key={version.id}>
            <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2">
                  v{version.versionNo}
                  {version.isCurrent ? <Badge variant="success">Aktif</Badge> : null}
                  <Badge variant="outline">{index === 0 ? "Kiri" : "Kanan"}</Badge>
                </CardTitle>
                <p className="mt-1 text-[11px] text-muted">
                  {version.uploadedBy.name} · {formatDateTime(version.createdAt)}
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Berkas</span>
                <span className="max-w-[60%] truncate font-medium text-navy-900">
                  {version.fileName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Ukuran</span>
                <span className="text-navy-900 tabular">{formatFileSize(version.sizeBytes)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Confidence OCR</span>
                <span className="text-navy-900 tabular">
                  {version.ocrConfidence ? `${Math.round(toNumber(version.ocrConfidence))}%` : "—"}
                </span>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">SHA-256</p>
                <p className="mt-1 break-all rounded-md bg-canvas/70 p-2 font-mono text-[10px] leading-relaxed text-navy-800">
                  {version.checksumSha256}
                </p>
              </div>
              {version.changeNote ? (
                <p className="rounded-md bg-canvas/70 p-2 text-[11px] leading-relaxed text-muted">
                  {version.changeNote}
                </p>
              ) : null}
              <div>
                <p className="mb-1 flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide text-muted">
                  <ScanText className="size-3" /> Teks OCR
                </p>
                {version.ocrText ? (
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-surface p-2.5 text-[10.5px] leading-relaxed text-muted">
                    {version.ocrText}
                  </pre>
                ) : (
                  <p className="rounded-md border border-line p-2.5 text-[11px] text-muted">
                    Tidak ada teks OCR untuk versi ini.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
