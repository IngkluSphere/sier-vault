import Link from "next/link";
import type { Prisma } from "@prisma/client";
import {
  Archive,
  ArrowRight,
  Boxes,
  Filter,
  MapPin,
  PackageSearch,
  Plus,
  Search,
  TriangleAlert,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import {
  can,
  canViewBoxLocation,
  LOCATION_GRANTING_BORROW_STATUSES,
  maskPhysicalCode,
} from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { AVAILABILITY_LABELS, CONDITION_LABELS } from "@/lib/utils/labels";
import { formatDate, formatNumber } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Arsip Fisik" };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function availabilityTone(status: string) {
  if (status === "STORED") return "success" as const;
  if (status === "BORROWED") return "warning" as const;
  if (status === "MISSING" || status === "DAMAGED") return "danger" as const;
  return "outline" as const;
}

export default async function PhysicalPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  const q = first(params.q).trim();
  const availability = first(params.availability);
  const condition = first(params.condition);
  const buildingId = first(params.building);

  const filters: Prisma.PhysicalArchiveWhereInput[] = [
    { deletedAt: null },
    { document: documentScopeFor(user) },
  ];

  if (q) {
    filters.push({
      OR: [
        { physicalCode: { contains: q } },
        { document: { docNumber: { contains: q } } },
        { document: { title: { contains: q } } },
      ],
    });
  }
  if (["STORED", "BORROWED", "UNDER_REVIEW", "MOVED", "MISSING", "DAMAGED"].includes(availability)) {
    filters.push({ availability: availability as Prisma.PhysicalArchiveWhereInput["availability"] });
  }
  if (["BAIK", "RUSAK_RINGAN", "RUSAK_BERAT"].includes(condition)) {
    filters.push({ condition: condition as Prisma.PhysicalArchiveWhereInput["condition"] });
  }
  if (buildingId) filters.push({ box: { shelf: { cabinet: { room: { buildingId } } } } });

  const where: Prisma.PhysicalArchiveWhereInput = { AND: filters };
  const scope: Prisma.PhysicalArchiveWhereInput = {
    deletedAt: null,
    document: documentScopeFor(user),
  };

  const [archives, total, scopeTotal, stored, borrowed, problem, buildings] = await Promise.all([
    prisma.physicalArchive.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: {
        document: {
          select: {
            id: true,
            docNumber: true,
            title: true,
            confidentiality: true,
            status: true,
            category: { select: { name: true } },
            division: { select: { name: true } },
          },
        },
        box: {
          include: {
            shelf: {
              include: {
                cabinet: {
                  include: { room: { include: { building: true } } },
                },
              },
            },
          },
        },
        custodian: { select: { name: true } },
        borrows: {
          where: { status: { in: ["SUBMITTED", "APPROVED", "HANDED_OVER", "OVERDUE"] } },
          select: { id: true, requestNo: true, status: true, requesterId: true },
          take: 5,
        },
      },
    }),
    prisma.physicalArchive.count({ where }),
    prisma.physicalArchive.count({ where: scope }),
    prisma.physicalArchive.count({ where: { AND: [scope, { availability: "STORED" }] } }),
    prisma.physicalArchive.count({ where: { AND: [scope, { availability: "BORROWED" }] } }),
    prisma.physicalArchive.count({
      where: { AND: [scope, { availability: { in: ["MISSING", "DAMAGED"] } }] },
    }),
    prisma.archiveBuilding.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const hasFilters = Boolean(q || availability || condition || buildingId);
  const canManage = can(user.role, "physical.manage");

  return (
    <div>
      <PageHeader
        title="Arsip Fisik"
        description="Dokumen asli beserta lokasi boks dan status keberadaannya. Dokumen digital tidak otomatis berarti dokumen fisik tersedia."
        actions={
          canManage ? (
            <Link href="/physical/register" className={buttonVariants({ size: "sm" })}>
              <Plus /> Daftarkan arsip
            </Link>
          ) : undefined
        }
      />

      {first(params.created) === "1" ? (
        <Alert tone="success" title="Arsip fisik terdaftar" className="mb-4">
          QR Code dibuat otomatis dan arsip tercatat di boks yang dipilih.
        </Alert>
      ) : null}
      {first(params.deleted) === "1" ? (
        <Alert tone="success" title="Arsip fisik dihapus" className="mb-4">
          Arsip di-soft delete dan tidak lagi tampil. Berkas digital dan audit log tetap utuh.
        </Alert>
      ) : null}
      {first(params.error) ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {first(params.error)}
        </Alert>
      ) : null}

      <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Arsip terdaftar", value: scopeTotal, icon: Archive, tone: "bg-navy-50 text-navy-800" },
          { label: "Tersimpan", value: stored, icon: Boxes, tone: "bg-emerald-50 text-emerald-700" },
          { label: "Dipinjam", value: borrowed, icon: MapPin, tone: "bg-amber-50 text-amber-700" },
          { label: "Bermasalah", value: problem, icon: TriangleAlert, tone: "bg-red-50 text-red-700" },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <span className={`grid size-9 place-items-center rounded-lg ${stat.tone}`}>
                <stat.icon className="size-4" />
              </span>
              <div>
                <p className="text-[11px] text-muted">{stat.label}</p>
                <p className="font-display text-lg font-semibold text-navy-900 tabular">
                  {formatNumber(stat.value)}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card className="mb-4">
        <CardContent className="p-4">
          <form action="/physical" method="get" className="grid gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari kode fisik, nomor, atau nama dokumen…"
                className="pl-9"
                aria-label="Cari arsip fisik"
              />
            </div>
            <div className="md:col-span-2">
              <Select name="availability" defaultValue={availability} aria-label="Filter status">
                <option value="">Semua status</option>
                {Object.entries(AVAILABILITY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select name="condition" defaultValue={condition} aria-label="Filter kondisi">
                <option value="">Semua kondisi</option>
                {Object.entries(CONDITION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select name="building" defaultValue={buildingId} aria-label="Filter gedung">
                <option value="">Semua gedung</option>
                {buildings.map((building) => (
                  <option key={building.id} value={building.id}>
                    {building.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-1">
              <Button type="submit" className="w-full" aria-label="Terapkan filter">
                <Filter className="size-4" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {archives.length === 0 ? (
        <EmptyState
          icon={PackageSearch}
          title={hasFilters ? "Tidak ada arsip yang cocok" : "Belum ada arsip fisik"}
          description={
            hasFilters
              ? "Ubah kata kunci atau longgarkan filter."
              : "Daftarkan dokumen asli ke boks penyimpanan agar lokasinya dapat dilacak. Dokumen digital tetap terpisah dari keberadaan fisik."
          }
          action={
            canManage ? (
              <Link href="/physical/register" className={buttonVariants({ size: "sm" })}>
                <Plus /> Daftarkan arsip fisik
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-canvas/60">
                <TableHead>Arsip fisik</TableHead>
                <TableHead className="hidden lg:table-cell">Lokasi</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Kondisi</TableHead>
                <TableHead className="hidden xl:table-cell">Peminjaman</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {archives.map((archive) => {
                const activeBorrow = archive.borrows[0];
                const hasApprovedBorrow = archive.borrows.some(
                  (borrow) =>
                    borrow.requesterId === user.id &&
                    (LOCATION_GRANTING_BORROW_STATUSES as readonly string[]).includes(
                      borrow.status,
                    ),
                );
                return (
                  <TableRow key={archive.id} className="group">
                    <TableCell className="min-w-[240px]">
                      <Link href={`/physical/${archive.id}`} className="block">
                        <span className="font-medium text-navy-900 group-hover:text-accent-blue">
                          {canViewBoxLocation(user.role, hasApprovedBorrow)
                            ? archive.physicalCode
                            : maskPhysicalCode(archive.physicalCode)}
                        </span>
                        <span className="mt-0.5 block max-w-[380px] truncate text-[12px] text-muted">
                          {archive.document.docNumber} · {archive.document.title}
                        </span>
                        <span className="mt-1 block text-[10.5px] text-slate-400">
                          {archive.document.category.name} · {archive.document.division.name}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="hidden max-w-[260px] lg:table-cell">
                      <span className="block truncate text-[11.5px] text-navy-800">
                        {!archive.box
                          ? "Belum ditempatkan"
                          : canViewBoxLocation(user.role, hasApprovedBorrow)
                            ? [
                                archive.box.shelf.cabinet.room.building.name,
                                archive.box.shelf.cabinet.room.name,
                                archive.box.shelf.cabinet.name,
                                archive.box.shelf.name,
                                archive.box.name,
                              ].join(" › ")
                            : "Menunggu persetujuan Admin Kearsipan"}
                      </span>
                      <span className="text-[10.5px] text-slate-400">
                        {archive.custodian ? `PJ: ${archive.custodian.name}` : "Tanpa penanggung jawab"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={availabilityTone(archive.availability)}>
                        {AVAILABILITY_LABELS[archive.availability] ?? archive.availability}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <Badge
                        variant={
                          archive.condition === "BAIK"
                            ? "success"
                            : archive.condition === "RUSAK_RINGAN"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {CONDITION_LABELS[archive.condition] ?? archive.condition}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden text-[11.5px] xl:table-cell">
                      {activeBorrow ? (
                        <span className="text-amber-700">
                          {activeBorrow.requestNo} ·{" "}
                          {activeBorrow.status === "SUBMITTED"
                            ? "menunggu"
                            : activeBorrow.status === "APPROVED"
                              ? "disetujui"
                              : activeBorrow.status === "HANDED_OVER"
                                ? "dipinjam"
                                : "terlambat"}
                        </span>
                      ) : (
                        <span className="text-slate-400">Tidak ada</span>
                      )}
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        Dicek {formatDate(archive.lastCheckedAt)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/physical/${archive.id}`}
                        className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-navy-50 hover:text-accent-blue"
                        aria-label={`Buka ${archive.physicalCode}`}
                      >
                        <ArrowRight className="size-4" />
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="border-t border-line px-4 py-3 text-[11.5px] text-muted">
            Menampilkan {formatNumber(archives.length)} dari {formatNumber(total)} arsip
            {total > archives.length ? " (maksimal 100)" : ""}.
          </div>
        </Card>
      )}
    </div>
  );
}
