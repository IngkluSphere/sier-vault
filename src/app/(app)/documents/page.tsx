import Link from "next/link";
import type { Prisma } from "@prisma/client";
import {
  ArrowRight,
  CalendarClock,
  FileStack,
  Filter,
  FolderOpen,
  Plus,
  Search,
  ShieldAlert,
  UploadCloud,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import {
  CONFIDENTIALITY_LABELS,
  can,
  visibleLevels,
  type ConfidentialityLevel,
} from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import {
  daysUntil,
  expiryLabel,
  expiryTone,
  formatDate,
  formatNumber,
} from "@/lib/utils/format";
import {
  DOCUMENT_STATUS_LABELS,
  INTEGRITY_LABELS,
  expiryToneToBadge,
  integrityTone,
} from "@/lib/utils/labels";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Arsip Digital" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 12;
const STATUS_VALUES = ["DRAFT", "PENDING_VERIFICATION", "APPROVED", "ARCHIVED", "REJECTED", "EXPIRED"];
const EXPIRY_VALUES = ["expired", "soon", "safe", "none"] as const;

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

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

function buildHref(base: SearchParams, overrides: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(base)) {
    const single = first(value);
    if (single) params.set(key, single);
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined || value === "") params.delete(key);
    else params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/documents?${query}` : "/documents";
}

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  const q = first(params.q).trim();
  const categoryId = first(params.category);
  const divisionId = first(params.division);
  const confidentiality = first(params.confidentiality);
  const status = first(params.status);
  const expiry = first(params.expiry);
  const file = first(params.file);
  const page = Math.max(1, Number.parseInt(first(params.page), 10) || 1);

  const now = new Date();
  const in90 = new Date(now);
  in90.setDate(in90.getDate() + 90);

  const filters: Prisma.DocumentWhereInput[] = [documentScopeFor(user)];

  if (q) {
    filters.push({
      OR: [
        { docNumber: { contains: q } },
        { title: { contains: q } },
        { versions: { some: { ocrText: { contains: q } } } },
      ],
    });
  }
  if (categoryId) filters.push({ categoryId });
  if (divisionId && (user.role === "ADMIN_KEARSIPAN" || divisionId === user.divisionId)) {
    filters.push({ divisionId });
  }
  if (
    confidentiality &&
    visibleLevels(user.role).includes(confidentiality as ConfidentialityLevel)
  ) {
    filters.push({ confidentiality: confidentiality as ConfidentialityLevel });
  }
  if (status && STATUS_VALUES.includes(status)) {
    filters.push({ status: status as Prisma.DocumentWhereInput["status"] });
  }
  if (expiry === "expired") filters.push({ validUntil: { lt: now } });
  if (expiry === "soon") filters.push({ validUntil: { gte: now, lte: in90 } });
  if (expiry === "safe") filters.push({ validUntil: { gt: in90 } });
  if (expiry === "none") filters.push({ validUntil: null });
  if (file === "none") filters.push({ versions: { none: {} } });
  if (file === "yes") filters.push({ versions: { some: {} } });

  const where: Prisma.DocumentWhereInput = { AND: filters };

  const [documents, total, categories, divisions, totalAll, draftCount] = await Promise.all([
    prisma.document.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        category: { select: { name: true, code: true } },
        division: { select: { name: true } },
        versions: {
          where: { isCurrent: true },
          select: { id: true, versionNo: true, sizeBytes: true, ocrConfidence: true },
          take: 1,
        },
        hashes: {
          select: { verifyStatus: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    }),
    prisma.document.count({ where }),
    prisma.documentCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.division.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.document.count({ where: documentScopeFor(user) }),
    prisma.document.count({ where: { AND: [documentScopeFor(user), { status: "DRAFT" }] } }),
  ]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(
    q || categoryId || divisionId || confidentiality || status || expiry || file,
  );
  const uploadAllowed = can(user.role, "document.upload");

  return (
    <div>
      <PageHeader
        title="Arsip Digital"
        description="Pusat dokumen digital: unggah, OCR, pengindeksan, dan pemantauan integritas berkas. Setiap baris dibaca langsung dari database sesuai kewenangan role Anda."
        actions={
          uploadAllowed ? (
            <Link href="/documents/upload" className={buttonVariants({ size: "sm" })}>
              <Plus /> Unggah dokumen
            </Link>
          ) : undefined
        }
      />

      {first(params.deleted) === "1" ? (
        <Alert tone="success" title="Dokumen dihapus" className="mb-4">
          Dokumen dipindahkan ke status terhapus (soft delete) dan tercatat di audit log. Berkas
          fisik tidak otomatis dimusnahkan.
        </Alert>
      ) : null}
      {first(params.created) === "1" ? (
        <Alert tone="success" title="Dokumen tersimpan" className="mb-4">
          Berkas berhasil diunggah. Dokumen berstatus Draft dan menunggu verifikasi pada tahap
          persetujuan.
        </Alert>
      ) : null}
      {first(params.error) ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {first(params.error)}
        </Alert>
      ) : null}

      <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-navy-50 text-navy-800">
              <FileStack className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Dokumen terlihat</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(totalAll)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-amber-50 text-amber-700">
              <ShieldAlert className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Status draft</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(draftCount)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-sky-50 text-sky-700">
              <Search className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Hasil filter</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(total)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-700">
              <CalendarClock className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Akses berkas</p>
              <p className="text-[12px] font-semibold text-navy-900">
                {visibleLevels(user.role).length} level kerahasiaan
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      <Card className="mb-4">
        <CardContent className="p-4">
          <form action="/documents" method="get" className="grid gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari nomor, judul, atau teks hasil OCR…"
                className="pl-9"
                aria-label="Kata kunci pencarian dokumen"
              />
            </div>
            <div className="md:col-span-2">
              <Select name="category" defaultValue={categoryId} aria-label="Filter kategori">
                <option value="">Semua kategori</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select name="division" defaultValue={divisionId} aria-label="Filter divisi">
                <option value="">Semua divisi</option>
                {divisions.map((division) => (
                  <option key={division.id} value={division.id}>
                    {division.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select
                name="confidentiality"
                defaultValue={confidentiality}
                aria-label="Filter kerahasiaan"
              >
                <option value="">Semua kerahasiaan</option>
                {visibleLevels(user.role).map((level) => (
                  <option key={level} value={level}>
                    {CONFIDENTIALITY_LABELS[level]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-1">
              <Button type="submit" className="w-full" aria-label="Terapkan filter">
                <Filter className="size-4" />
              </Button>
            </div>

            <div className="md:col-span-3">
              <Select name="status" defaultValue={status} aria-label="Filter status dokumen">
                <option value="">Semua status</option>
                {STATUS_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {DOCUMENT_STATUS_LABELS[value]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-3">
              <Select name="expiry" defaultValue={expiry} aria-label="Filter masa berlaku">
                <option value="">Semua masa berlaku</option>
                <option value="expired">Sudah kedaluwarsa</option>
                <option value="soon">≤ 90 hari lagi</option>
                <option value="safe">Lebih dari 90 hari</option>
                <option value="none">Tanpa masa berlaku</option>
              </Select>
            </div>
            {hasFilters ? (
              <div className="md:col-span-6 md:flex md:items-center md:justify-end">
                <Link
                  href="/documents"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium text-muted hover:bg-navy-50"
                >
                  Reset filter
                </Link>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {documents.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={hasFilters ? "Tidak ada dokumen yang cocok" : "Belum ada dokumen digital"}
          description={
            hasFilters
              ? "Coba ubah kata kunci atau longgarkan filter. Pencarian juga menjangkau teks hasil OCR."
              : "Unggah dokumen PDF, JPG, atau PNG pertama Anda. Metadata dapat diisi dari hasil OCR dan tetap dapat dikoreksi manual."
          }
          action={
            uploadAllowed ? (
              <Link href="/documents/upload" className={buttonVariants({ size: "sm" })}>
                <UploadCloud /> Unggah dokumen
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-canvas/60">
                <TableHead>Dokumen</TableHead>
                <TableHead className="hidden lg:table-cell">Divisi</TableHead>
                <TableHead>Kerahasiaan</TableHead>
                <TableHead className="hidden md:table-cell">Status</TableHead>
                <TableHead className="hidden md:table-cell">Masa berlaku</TableHead>
                <TableHead className="hidden xl:table-cell">Integritas</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.map((document) => {
                const currentVersion = document.versions[0];
                const integrity = document.hashes[0]?.verifyStatus ?? "UNVERIFIED";
                const days = daysUntil(document.validUntil);

                return (
                  <TableRow key={document.id} className="group">
                    <TableCell className="min-w-[240px]">
                      <Link href={`/documents/${document.id}`} className="block">
                        <span className="flex items-center gap-2">
                          <span className="font-medium text-navy-900 group-hover:text-accent-blue">
                            {document.docNumber}
                          </span>
                          {!currentVersion ? (
                            <Badge variant="warning" className="px-1.5 text-[10px]">
                              Tanpa berkas
                            </Badge>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block max-w-[380px] truncate text-[12px] text-muted">
                          {document.title}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-400">
                          <span>{document.category.name}</span>
                          {currentVersion?.ocrConfidence ? (
                            <span>· OCR {Math.round(Number(currentVersion.ocrConfidence))}%</span>
                          ) : null}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="hidden text-[12.5px] text-muted lg:table-cell">
                      {document.division.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant={confidentialityTone(document.confidentiality)}>
                        {CONFIDENTIALITY_LABELS[document.confidentiality]}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge variant={statusTone(document.status)}>
                        {DOCUMENT_STATUS_LABELS[document.status] ?? document.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="text-[12px] text-navy-800">
                        {document.validUntil ? formatDate(document.validUntil) : "—"}
                      </div>
                      {document.validUntil ? (
                        <Badge
                          variant={expiryToneToBadge(expiryTone(days))}
                          className="mt-1 px-1.5 text-[10px]"
                        >
                          {expiryLabel(days)}
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden xl:table-cell">
                      <Badge variant={integrityTone(integrity)}>
                        {INTEGRITY_LABELS[integrity] ?? integrity}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/documents/${document.id}`}
                        className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-navy-50 hover:text-accent-blue"
                        aria-label={`Buka ${document.docNumber}`}
                      >
                        <ArrowRight className="size-4" />
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <div className="flex flex-col gap-2 border-t border-line px-4 py-3 text-[12px] text-muted sm:flex-row sm:items-center sm:justify-between">
            <p>
              Menampilkan {formatNumber((page - 1) * PAGE_SIZE + 1)}–
              {formatNumber(Math.min(page * PAGE_SIZE, total))} dari {formatNumber(total)} dokumen
            </p>
            <div className="flex items-center gap-1.5">
              {page > 1 ? (
                <Link
                  href={buildHref(params, { page: page - 1 })}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Sebelumnya
                </Link>
              ) : (
                <span className={buttonVariants({ variant: "outline", size: "sm" }) + " pointer-events-none opacity-40"}>
                  Sebelumnya
                </span>
              )}
              <span className="px-2 tabular">
                {page} / {pageCount}
              </span>
              {page < pageCount ? (
                <Link
                  href={buildHref(params, { page: page + 1 })}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Berikutnya
                </Link>
              ) : (
                <span className={buttonVariants({ variant: "outline", size: "sm" }) + " pointer-events-none opacity-40"}>
                  Berikutnya
                </span>
              )}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
