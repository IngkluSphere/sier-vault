import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  BadgeCheck,
  CalendarClock,
  Download,
  ExternalLink,
  FileText,
  History,
  Info,
  Lock,
  MapPin,
  Pencil,
  RotateCcw,
  ScanText,
  Send,
  ShieldCheck,
  ShieldQuestion,
  UserRound,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import {
  can,
  canAccessFile,
  canEditDocument,
  canViewBoxLocation,
  LOCATION_GRANTING_BORROW_STATUSES,
  maskPhysicalCode,
  CONFIDENTIALITY_LABELS,
} from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { archiveDocumentAction, submitForApprovalAction } from "@/lib/actions/approvals";
import { restoreDocumentVersionAction, verifyDocumentHashAction } from "@/lib/actions/documents";
import {
  daysUntil,
  expiryLabel,
  expiryTone,
  formatDate,
  formatDateTime,
  formatFileSize,
  formatRelative,
  formatRupiah,
  toNumber,
} from "@/lib/utils/format";
import {
  AVAILABILITY_LABELS,
  BORROW_STATUS_LABELS,
  CONDITION_LABELS,
  DOCUMENT_STATUS_LABELS,
  INTEGRITY_LABELS,
  actionLabel,
  expiryToneToBadge,
  integrityTone,
} from "@/lib/utils/labels";
import { cn } from "@/lib/utils/cn";
import { DeleteDocumentButton } from "@/components/documents/delete-document-button";
import { SubmitButton } from "@/components/shared/submit-button";
import { SecretWatermark } from "@/components/documents/secret-watermark";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

function statusTone(status: string) {
  if (status === "APPROVED" || status === "ARCHIVED") return "success" as const;
  if (status === "REJECTED" || status === "EXPIRED") return "danger" as const;
  if (status === "PENDING_VERIFICATION") return "warning" as const;
  return "outline" as const;
}

function confidentialityTone(level: string) {
  if (level === "RAHASIA") return "danger" as const;
  if (level === "TERBATAS") return "warning" as const;
  if (level === "INTERNAL") return "info" as const;
  return "outline" as const;
}

function permissionLabel(level: string, allowed: boolean): string {
  if (level === "PUBLIK" || level === "INTERNAL") {
    return allowed ? "Terbuka untuk semua role aktif." : "Akses ditolak.";
  }
  if (level === "TERBATAS") {
    return allowed
      ? "Hanya Admin Kearsipan dan divisi pemilik yang dapat membuka berkas."
      : "Metadata terlihat, tetapi berkas hanya dapat dibuka Admin Kearsipan atau divisi pemilik.";
  }
  return allowed
    ? "Berkas rahasia: hanya Admin Kearsipan dan divisi pemilik."
    : "Berkas rahasia terkunci untuk role/divisi Anda.";
}

export default async function DocumentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    created?: string;
    updated?: string;
    error?: string;
    submitted?: string;
    archived?: string;
    verified?: string;
    versionAdded?: string;
    restored?: string;
  }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;

  const document = await prisma.document.findFirst({
    where: { AND: [{ id }, documentScopeFor(user)] },
    include: {
      category: true,
      division: true,
      company: true,
      picUser: { select: { id: true, name: true, email: true } },
      uploader: { select: { id: true, name: true, email: true } },
      versions: {
        orderBy: { versionNo: "desc" },
        include: { uploadedBy: { select: { name: true } } },
      },
      metadata: { orderBy: [{ source: "asc" }, { key: "asc" }] },
      hashes: {
        orderBy: { createdAt: "desc" },
        include: { verifiedBy: { select: { name: true } } },
      },
      physical: {
        include: {
          custodian: { select: { name: true } },
          box: {
            include: {
              shelf: {
                include: {
                  cabinet: {
                    include: {
                      room: { include: { building: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      borrows: {
        orderBy: { createdAt: "desc" },
        take: 3,
        select: { id: true, requestNo: true, status: true, requestedFrom: true, requestedUntil: true },
      },
      approvals: {
        orderBy: { submittedAt: "desc" },
        take: 3,
        include: {
          submittedBy: { select: { name: true } },
          decidedBy: { select: { name: true } },
          histories: {
            orderBy: { createdAt: "desc" },
            take: 5,
            include: { actor: { select: { name: true } } },
          },
        },
      },
    },
  });

  if (!document) notFound();

  const currentVersion = document.versions.find((version) => version.isCurrent) ?? document.versions[0];
  const currentHash = currentVersion
    ? document.hashes.find((hash) => hash.versionId === currentVersion.id) ?? document.hashes[0]
    : document.hashes[0];

  const fileAccess = currentVersion
    ? canAccessFile(user.role, document.confidentiality, user.divisionId, document.divisionId)
    : false;

  const canEdit = canEditDocument(user.role, user.id, user.divisionId, document);
  const isAdmin = user.role === "ADMIN_KEARSIPAN";
  const canVerify = can(user.role, "document.verify");
  const approvedBorrowCount = await prisma.borrowRequest.count({
    where: {
      documentId: document.id,
      requesterId: user.id,
      status: { in: [...LOCATION_GRANTING_BORROW_STATUSES] },
    },
  });
  const showBoxLocation = canViewBoxLocation(user.role, approvedBorrowCount > 0);

  const auditTrail = await prisma.auditLog.findMany({
    where: { entityType: "DOCUMENT", entityId: document.id },
    orderBy: { id: "desc" },
    take: 12,
    include: { actor: { select: { name: true } } },
  });

  const days = daysUntil(document.validUntil);
  const box = document.physical?.box;
  const locationParts = [
    box?.shelf?.cabinet?.room?.building?.name,
    box?.shelf?.cabinet?.room?.name,
    box?.shelf?.cabinet?.name,
    box?.shelf?.name,
    box?.name,
  ].filter((part): part is string => Boolean(part));

  const ocrMetadata = document.metadata.filter((item) => item.source === "OCR");
  const manualMetadata = document.metadata.filter((item) => item.source === "MANUAL");

  return (
    <div>
      <div className="mb-3">
        <Link
          href="/documents"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke daftar dokumen
        </Link>
      </div>

      <PageHeader
        title={document.docNumber}
        description={document.title}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {currentVersion && fileAccess ? (
              <>
                <Link
                  href={`/api/files/${currentVersion.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <ExternalLink /> Buka berkas
                </Link>
                <Link
                  href={`/api/files/${currentVersion.id}?download=1`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Download /> Unduh
                </Link>
              </>
            ) : null}
            {canEdit ? (
              <>
                <Link
                  href={`/documents/${document.id}/edit`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <Pencil /> Edit metadata
                </Link>
                <Link
                  href={`/documents/${document.id}/versions/new`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <History /> Tambah versi
                </Link>
              </>
            ) : null}
            {isAdmin ? (
              <DeleteDocumentButton documentId={document.id} docNumber={document.docNumber} />
            ) : null}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={statusTone(document.status)}>
          {DOCUMENT_STATUS_LABELS[document.status] ?? document.status}
        </Badge>
        <Badge variant={confidentialityTone(document.confidentiality)}>
          {CONFIDENTIALITY_LABELS[document.confidentiality]}
        </Badge>
        <Badge variant="outline">{document.category.name}</Badge>
        <Badge variant="outline">{document.division.name}</Badge>
        <Badge variant={currentHash ? integrityTone(currentHash.verifyStatus) : "outline"}>
          Integritas {INTEGRITY_LABELS[currentHash?.verifyStatus ?? "UNVERIFIED"]}
        </Badge>
        {document.validUntil ? (
          <Badge variant={expiryToneToBadge(expiryTone(days))}>{expiryLabel(days)}</Badge>
        ) : null}
      </div>

      {query.created === "1" ? (
        <Alert tone="success" title="Dokumen berhasil diunggah" className="mb-4">
          Berkas tersimpan dengan checksum SHA-256 dan tercatat di audit log. Verifikasi metadata
          oleh Admin Kearsipan dijadwalkan pada tahap Persetujuan.
        </Alert>
      ) : null}
      {query.updated === "1" ? (
        <Alert tone="success" title="Metadata diperbarui" className="mb-4">
          Perubahan metadata tercatat di audit log.
        </Alert>
      ) : null}
      {query.versionAdded ? (
        <Alert tone="success" title="Versi baru tersimpan" className="mb-4">
          Versi {query.versionAdded} menjadi versi aktif. Versi lama tetap tersedia di riwayat.
        </Alert>
      ) : null}
      {query.restored ? (
        <Alert tone="success" title="Versi dipulihkan" className="mb-4">
          Versi {query.restored} kini menjadi versi aktif. Berkas versi lain tidak diubah.
        </Alert>
      ) : null}
      {query.submitted === "1" ? (
        <Alert tone="success" title="Diajukan untuk verifikasi" className="mb-4">
          Admin Kearsipan menerima notifikasi dan akan memutuskan di halaman Persetujuan.
        </Alert>
      ) : null}
      {query.archived === "1" ? (
        <Alert tone="success" title="Ditetapkan sebagai arsip resmi" className="mb-4">
          Status dokumen menjadi Arsip Resmi dan tercatat di audit log.
        </Alert>
      ) : null}
      {query.verified === "valid" ? (
        <Alert tone="success" title="Checksum cocok" className="mb-4">
          SHA-256 berkas di penyimpanan sama dengan yang tercatat saat diarsipkan.
        </Alert>
      ) : null}
      {query.verified === "invalid" ? (
        <Alert tone="danger" title="Checksum TIDAK cocok" className="mb-4">
          Berkas di penyimpanan berbeda dari catatan aslinya, atau tidak ditemukan. Periksa audit log
          dan hubungi Admin.
        </Alert>
      ) : null}
      {query.error ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Pratinjau berkas</CardTitle>
                <CardDescription>
                  {currentVersion
                    ? `${currentVersion.fileName} · versi ${currentVersion.versionNo} · ${formatFileSize(currentVersion.sizeBytes)}`
                    : "Belum ada berkas digital untuk dokumen ini."}
                </CardDescription>
              </div>
              {document.confidentiality === "RAHASIA" && fileAccess ? (
                <Badge variant="danger">
                  <Lock className="size-3" /> Watermark aktif
                </Badge>
              ) : null}
            </CardHeader>
            <CardContent>
              {!currentVersion ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas/60 px-6 py-14 text-center">
                  <FileText className="size-7 text-muted" />
                  <p className="mt-2 text-[13px] font-semibold text-navy-900">
                    Dokumen tanpa berkas digital
                  </p>
                  <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted">
                    Metadata tetap tersedia, tetapi belum ada PDF/gambar yang dapat dipratinjau.
                  </p>
                </div>
              ) : !fileAccess ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-amber-100 bg-amber-50/70 px-6 py-14 text-center">
                  <Lock className="size-7 text-amber-700" />
                  <p className="mt-2 text-[13px] font-semibold text-amber-900">
                    Berkas terkunci
                  </p>
                  <p className="mt-1 max-w-md text-[12px] leading-relaxed text-amber-800">
                    {permissionLabel(document.confidentiality, fileAccess)}
                  </p>
                </div>
              ) : currentVersion.mimeType === "application/pdf" ? (
                <div className="relative overflow-hidden rounded-xl border border-line bg-slate-100">
                  <iframe
                    src={`/api/files/${currentVersion.id}#toolbar=0&navpanes=0`}
                    title={`Pratinjau ${document.docNumber}`}
                    className="h-[560px] w-full"
                  />
                  {document.confidentiality === "RAHASIA" ? (
                    <SecretWatermark
                      label={`RAHASIA · ${document.docNumber} · ${user.email} · ${formatDateTime(new Date())}`}
                    />
                  ) : null}
                </div>
              ) : (
                <div className="relative overflow-hidden rounded-xl border border-line bg-slate-100 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/files/${currentVersion.id}`}
                    alt={`Pratinjau ${document.docNumber}`}
                    className="mx-auto max-h-[560px] w-auto rounded-lg object-contain"
                  />
                  {document.confidentiality === "RAHASIA" ? (
                    <SecretWatermark
                      label={`RAHASIA · ${document.docNumber} · ${user.email} · ${formatDateTime(new Date())}`}
                    />
                  ) : null}
                </div>
              )}

              {currentVersion && fileAccess && document.confidentiality === "RAHASIA" ? (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
                  <ShieldCheck className="size-3.5 text-teal" />
                  Watermark menampilkan identitas pembuka. Setiap pratinjau dan unduhan tercatat di
                  audit log.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Metadata dokumen</CardTitle>
              <CardDescription>
                Data kanonis yang dipakai untuk pencarian, monitoring, dan laporan.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Nomor dokumen
                  </dt>
                  <dd className="mt-1 text-[13px] font-medium text-navy-900">
                    {document.docNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Kategori
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">{document.category.name}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Nama dokumen
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">{document.title}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Divisi pemilik
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">{document.division.name}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Perusahaan
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">{document.company.name}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Tanggal dokumen
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">{formatDate(document.docDate)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Nilai kontrak
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">
                    {document.contractValue ? formatRupiah(document.contractValue) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Berlaku
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">
                    {formatDate(document.validFrom)} — {formatDate(document.validUntil)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    PIC
                  </dt>
                  <dd className="mt-1 text-[13px] text-navy-900">
                    {document.picUser?.name ?? "—"}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
                    Catatan
                  </dt>
                  <dd className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-navy-800">
                    {document.notes?.trim() ? document.notes : "—"}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ScanText className="size-4 text-accent-blue" /> Hasil OCR & metadata tambahan
              </CardTitle>
              <CardDescription>
                OCR membantu pengisian awal, bukan pengganti pemeriksaan manusia.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Alert tone="warning" title="OCR tidak 100% akurat">
                Angka, nama pihak, dan tanggal dapat salah terbaca — terutama pada hasil pindai
                miring atau resolusi rendah. Selalu bandingkan dengan berkas asli.
              </Alert>

              {currentVersion?.ocrText ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-line bg-canvas/60 p-3">
                    <p className="text-[10.5px] uppercase tracking-wide text-muted">Confidence</p>
                    <p className="mt-1 font-display text-lg font-semibold text-navy-900 tabular">
                      {currentVersion.ocrConfidence
                        ? `${Math.round(toNumber(currentVersion.ocrConfidence))}%`
                        : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-canvas/60 p-3">
                    <p className="text-[10.5px] uppercase tracking-wide text-muted">
                      Diproses
                    </p>
                    <p className="mt-1 text-[12.5px] font-medium text-navy-900">
                      {formatDateTime(currentVersion.ocrProcessedAt)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-canvas/60 p-3">
                    <p className="text-[10.5px] uppercase tracking-wide text-muted">
                      Panjang teks
                    </p>
                    <p className="mt-1 text-[12.5px] font-medium text-navy-900 tabular">
                      {currentVersion.ocrText.length.toLocaleString("id-ID")} karakter
                    </p>
                  </div>
                </div>
              ) : (
                <p className="rounded-lg border border-line bg-canvas/60 p-3 text-[12px] text-muted">
                  Tidak ada teks OCR tersimpan untuk versi ini.
                </p>
              )}

              {ocrMetadata.length + manualMetadata.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {ocrMetadata.length > 0 ? (
                    <div>
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Terdeteksi OCR
                      </p>
                      <ul className="space-y-1.5">
                        {ocrMetadata.map((item) => (
                          <li
                            key={item.id}
                            className="rounded-lg border border-line bg-surface p-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[12px] font-medium text-navy-900">
                                {item.key.replaceAll("_", " ")}
                              </span>
                              {item.confidence ? (
                                <Badge variant="outline" className="shrink-0 px-1.5 text-[10px]">
                                  {Math.round(toNumber(item.confidence))}%
                                </Badge>
                              ) : null}
                            </div>
                            <p className="mt-1 break-words text-[12px] text-muted">{item.value}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {manualMetadata.length > 0 ? (
                    <div>
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">
                        Metadata manual
                      </p>
                      <ul className="space-y-1.5">
                        {manualMetadata.map((item) => (
                          <li
                            key={item.id}
                            className="rounded-lg border border-line bg-surface p-2.5"
                          >
                            <span className="text-[12px] font-medium text-navy-900">
                              {item.key.replaceAll("_", " ")}
                            </span>
                            <p className="mt-1 break-words text-[12px] text-muted">{item.value}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {currentVersion?.ocrText ? (
                <details className="rounded-lg border border-line bg-canvas/50 p-3">
                  <summary className="cursor-pointer text-[12px] font-medium text-navy-800">
                    Lihat teks OCR mentah
                  </summary>
                  <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted">
                    {currentVersion.ocrText}
                  </pre>
                </details>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4 text-accent-blue" /> Riwayat versi
              </CardTitle>
              <CardDescription>
                Setiap versi memiliki checksum sendiri. Versi lama tidak dihapus otomatis.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {document.versions.length === 0 ? (
                <p className="px-5 pb-5 text-[12px] text-muted">Belum ada versi berkas.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Versi</TableHead>
                      <TableHead>Berkas</TableHead>
                      <TableHead className="hidden sm:table-cell">Diunggah</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="w-24">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {document.versions.map((version) => (
                      <TableRow key={version.id}>
                        <TableCell className="pl-5 font-medium text-navy-900 tabular">
                          v{version.versionNo}
                        </TableCell>
                        <TableCell>
                          <p className="max-w-[220px] truncate text-[12px] font-medium text-navy-800">
                            {version.fileName}
                          </p>
                          <p className="text-[10.5px] text-muted">
                            {formatFileSize(version.sizeBytes)} ·{" "}
                            {version.mimeType.replace("application/", "").toUpperCase()}
                          </p>
                        </TableCell>
                        <TableCell className="hidden text-[11.5px] text-muted sm:table-cell">
                          {version.uploadedBy.name}
                          <br />
                          {formatDate(version.createdAt)}
                        </TableCell>
                        <TableCell>
                          {version.isCurrent ? (
                            <Badge variant="success">Aktif</Badge>
                          ) : (
                            <Badge variant="outline">Arsip versi</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {fileAccess ? (
                              <>
                                <Link
                                  href={`/api/files/${version.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-navy-50 hover:text-accent-blue"
                                  aria-label={`Buka v${version.versionNo}`}
                                >
                                  <ExternalLink className="size-3.5" />
                                </Link>
                                <Link
                                  href={`/api/files/${version.id}?download=1`}
                                  className="grid size-7 place-items-center rounded-md text-muted hover:bg-navy-50 hover:text-accent-blue"
                                  aria-label={`Unduh v${version.versionNo}`}
                                >
                                  <Download className="size-3.5" />
                                </Link>
                              </>
                            ) : (
                              <Lock className="size-3.5 text-slate-300" />
                            )}
                            {document.versions.length > 1 ? (
                              <Link
                                href={`/documents/${document.id}/versions/compare?left=${currentVersion?.id ?? version.id}&right=${version.id}`}
                                className="grid size-7 place-items-center rounded-md text-muted hover:bg-navy-50 hover:text-accent-blue"
                                aria-label={`Bandingkan v${version.versionNo}`}
                              >
                                <ArrowLeftRight className="size-3.5" />
                              </Link>
                            ) : null}
                            {canEdit && !version.isCurrent ? (
                              <form action={restoreDocumentVersionAction}>
                                <input type="hidden" name="id" value={document.id} />
                                <input type="hidden" name="versionId" value={version.id} />
                                <SubmitButton
                                  variant="ghost"
                                  size="sm"
                                  className="size-7 p-0"
                                  pendingLabel=""
                                  aria-label={`Aktifkan v${version.versionNo}`}
                                >
                                  <RotateCcw className="size-3.5" />
                                </SubmitButton>
                              </form>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Jejak audit dokumen</CardTitle>
              <CardDescription>
                12 aktivitas terakhir yang menyentuh dokumen ini. Rantai hash lengkap dapat
                diperiksa melalui halaman Audit Log.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {auditTrail.length === 0 ? (
                <p className="text-[12px] text-muted">Belum ada aktivitas tercatat.</p>
              ) : (
                <ol className="space-y-3">
                  {auditTrail.map((entry) => (
                    <li key={entry.id} className="flex gap-3">
                      <span className="mt-1 size-2 shrink-0 rounded-full bg-accent-blue" />
                      <div className="min-w-0 flex-1 border-b border-line pb-3 last:border-0 last:pb-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-[12.5px] font-medium text-navy-900">
                            {actionLabel(entry.action)}
                          </p>
                          <span className="text-[10.5px] text-slate-400">
                            {formatDateTime(entry.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11.5px] text-muted">
                          {entry.description ?? "—"}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-slate-400">
                          {entry.actor?.name ?? entry.actorLabel ?? "Sistem"} · hash{" "}
                          {entry.entryHash.slice(0, 12)}…
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-teal" /> Integritas berkas
              </CardTitle>
              <CardDescription>Checksum byte-level untuk versi aktif.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-[12px]">
              {currentVersion ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Status</span>
                    <Badge variant={integrityTone(currentHash?.verifyStatus ?? "UNVERIFIED")}>
                      {INTEGRITY_LABELS[currentHash?.verifyStatus ?? "UNVERIFIED"]}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wide text-muted">
                      SHA-256 berkas
                    </p>
                    <p className="mt-1 break-all rounded-md bg-canvas/70 p-2 font-mono text-[10.5px] leading-relaxed text-navy-800">
                      {currentVersion.checksumSha256}
                    </p>
                  </div>
                  {currentHash ? (
                    <div>
                      <p className="text-[10.5px] uppercase tracking-wide text-muted">
                        HMAC tanda tangan
                      </p>
                      <p className="mt-1 break-all rounded-md bg-canvas/70 p-2 font-mono text-[10.5px] leading-relaxed text-navy-800">
                        {currentHash.hmacSignature}
                      </p>
                    </div>
                  ) : null}
                  <p className="text-[11px] leading-relaxed text-muted">
                    Checksum dihitung saat unggah. Status &quot;Belum diverifikasi&quot; berarti
                    kecocokan belum diuji ulang terhadap berkas fisik/server, bukan berarti berkas
                    rusak.
                  </p>
                  {currentHash?.verifiedAt ? (
                    <p className="text-[11px] text-muted">
                      Diverifikasi {formatDateTime(currentHash.verifiedAt)} oleh{" "}
                      {currentHash.verifiedBy?.name ?? "—"}.
                    </p>
                  ) : null}
                  {canVerify ? (
                    <form action={verifyDocumentHashAction}>
                      <input type="hidden" name="id" value={document.id} />
                      <SubmitButton
                        variant="outline"
                        size="sm"
                        pendingLabel="Memverifikasi…"
                        className="w-full"
                      >
                        <ShieldCheck /> Verifikasi ulang checksum
                      </SubmitButton>
                    </form>
                  ) : null}
                </>
              ) : (
                <div className="flex items-start gap-2 text-muted">
                  <ShieldQuestion className="mt-0.5 size-4 shrink-0" />
                  Belum ada berkas untuk dihitung checksum-nya.
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-4 text-accent-blue" /> Arsip fisik
              </CardTitle>
              <CardDescription>Hubungan dokumen digital dengan aslinya.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-[12px]">
              {document.physical ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Kode fisik</span>
                    <span className="font-medium text-navy-900">
                      {showBoxLocation
                        ? document.physical.physicalCode
                        : maskPhysicalCode(document.physical.physicalCode)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Ketersediaan</span>
                    <Badge
                      variant={
                        document.physical.availability === "STORED"
                          ? "success"
                          : document.physical.availability === "BORROWED"
                            ? "warning"
                            : "outline"
                      }
                    >
                      {AVAILABILITY_LABELS[document.physical.availability] ??
                        document.physical.availability}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Kondisi</span>
                    <span className="font-medium text-navy-900">
                      {CONDITION_LABELS[document.physical.condition] ?? document.physical.condition}
                    </span>
                  </div>
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wide text-muted">Lokasi</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-navy-800">
                      {locationParts.length === 0
                        ? "Belum ditentukan"
                        : showBoxLocation
                          ? locationParts.join(" › ")
                          : "Menunggu persetujuan Admin Kearsipan"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted">Pemeriksaan terakhir</span>
                    <span className="text-navy-900">
                      {formatDate(document.physical.lastCheckedAt)}
                    </span>
                  </div>
                  {document.physical.custodian ? (
                    <div className="flex items-center justify-between">
                      <span className="text-muted">Kustodian</span>
                      <span className="text-navy-900">{document.physical.custodian.name}</span>
                    </div>
                  ) : null}
                  {document.physical.notes ? (
                    <p className="rounded-lg bg-canvas/70 p-2 text-[11.5px] leading-relaxed text-muted">
                      {document.physical.notes}
                    </p>
                  ) : null}
                </>
              ) : (
                <div className="flex items-start gap-2 text-muted">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  Dokumen ini belum memiliki arsip fisik terdaftar. Pendaftaran arsip fisik tersedia
                  pada Tahap 3.
                </div>
              )}
              <p className="border-t border-line pt-2 text-[10.5px] leading-relaxed text-slate-400">
                Dokumen digital adalah salinan kerja. Arsip fisik asli tetap menjadi bukti hukum
                utama.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BadgeCheck className="size-4 text-accent-blue" /> Verifikasi & status arsip
              </CardTitle>
              <CardDescription>
                Draft → Menunggu verifikasi → Disetujui → Arsip resmi.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-[12px]">
              {document.approvals.length === 0 ? (
                <p className="text-muted">Belum ada pengajuan verifikasi.</p>
              ) : (
                <ul className="space-y-2">
                  {document.approvals.map((workflow) => (
                    <li key={workflow.id} className="rounded-lg border border-line p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge
                          variant={
                            workflow.status === "APPROVED"
                              ? "success"
                              : workflow.status === "ARCHIVED"
                                ? "navy"
                                : workflow.status === "REJECTED"
                                  ? "danger"
                                  : "warning"
                          }
                        >
                          {workflow.status === "PENDING_VERIFICATION"
                            ? "Menunggu verifikasi"
                            : workflow.status === "APPROVED"
                              ? "Disetujui"
                              : workflow.status === "ARCHIVED"
                                ? "Arsip resmi"
                                : "Ditolak"}
                        </Badge>
                        <span className="text-[10.5px] text-slate-400">
                          diajukan {formatDate(workflow.submittedAt)} oleh{" "}
                          {workflow.submittedBy.name}
                        </span>
                      </div>
                      {workflow.decisionNote ? (
                        <p className="mt-1.5 rounded-md bg-canvas/70 p-2 text-[11px] leading-relaxed text-muted">
                          Catatan Admin: {workflow.decisionNote}
                        </p>
                      ) : null}
                      {workflow.histories.length > 0 ? (
                        <ul className="mt-1.5 space-y-0.5">
                          {workflow.histories.map((history) => (
                            <li key={history.id} className="text-[10.5px] text-slate-400">
                              {actionLabel(history.action)} · {history.actor.name} ·{" "}
                              {formatDateTime(history.createdAt)}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}

              {canEdit && ["DRAFT", "REJECTED"].includes(document.status) ? (
                <form action={submitForApprovalAction}>
                  <input type="hidden" name="id" value={document.id} />
                  <button
                    type="submit"
                    className={cn(buttonVariants({ size: "sm" }), "w-full")}
                  >
                    <Send /> Ajukan verifikasi
                  </button>
                </form>
              ) : null}

              {isAdmin && document.status === "APPROVED" ? (
                <form action={archiveDocumentAction}>
                  <input type="hidden" name="id" value={document.id} />
                  <button
                    type="submit"
                    className={cn(buttonVariants({ size: "sm" }), "w-full")}
                  >
                    <Archive /> Tetapkan arsip resmi
                  </button>
                </form>
              ) : null}

              {document.status === "PENDING_VERIFICATION" ? (
                <p className="text-[11px] leading-relaxed text-muted">
                  Menunggu keputusan Admin Kearsipan di halaman Persetujuan.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserRound className="size-4 text-accent-blue" /> Riwayat pencatatan
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Diunggah oleh</span>
                <span className="text-right font-medium text-navy-900">
                  {document.uploader.name}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Tanggal unggah</span>
                <span className="text-right text-navy-900">
                  {formatDateTime(document.createdAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Terakhir diubah</span>
                <span className="text-right text-navy-900">
                  {formatRelative(document.updatedAt)}
                </span>
              </div>
              {document.borrows.length > 0 ? (
                <div className="border-t border-line pt-2">
                  <p className="text-[10.5px] uppercase tracking-wide text-muted">
                    Peminjaman terakhir
                  </p>
                  <ul className="mt-1 space-y-1">
                    {document.borrows.map((borrow) => (
                      <li key={borrow.id} className="text-[11.5px] text-navy-800">
                        {borrow.requestNo} · {BORROW_STATUS_LABELS[borrow.status] ?? borrow.status}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="size-4 text-accent-blue" /> Kewenangan akses
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[11.5px] leading-relaxed text-muted">
              <p className="font-medium text-navy-900">
                {CONFIDENTIALITY_LABELS[document.confidentiality]}
              </p>
              <p>{permissionLabel(document.confidentiality, fileAccess)}</p>
              <p className="text-[10.5px] text-slate-400">
                Role Anda: {user.roleName}
                {user.divisionName ? ` · ${user.divisionName}` : ""}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
