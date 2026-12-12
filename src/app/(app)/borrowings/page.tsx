import Link from "next/link";
import type { Prisma } from "@prisma/client";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Filter,
  Handshake,
  Hourglass,
  Plus,
  Search,
  TriangleAlert,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { can, canViewBoxLocation, maskPhysicalCode } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { BORROW_STATUS_LABELS } from "@/lib/utils/labels";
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

export const metadata = { title: "Peminjaman" };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

const STATUS_VALUES = [
  "SUBMITTED",
  "APPROVED",
  "HANDED_OVER",
  "RETURNED",
  "REJECTED",
  "OVERDUE",
  "CANCELLED",
];

function statusTone(status: string) {
  if (status === "RETURNED") return "success" as const;
  if (status === "REJECTED" || status === "CANCELLED") return "outline" as const;
  if (status === "OVERDUE") return "danger" as const;
  if (status === "HANDED_OVER" || status === "APPROVED") return "warning" as const;
  return "info" as const;
}

export default async function BorrowingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const canManage = can(user.role, "borrow.manage");

  const q = first(params.q).trim();
  const status = first(params.status);

  const filters: Prisma.BorrowRequestWhereInput[] = [];
  if (!canManage) filters.push({ requesterId: user.id });
  if (q) {
    filters.push({
      OR: [
        { requestNo: { contains: q } },
        { document: { docNumber: { contains: q } } },
        { document: { title: { contains: q } } },
        { requester: { name: { contains: q } } },
      ],
    });
  }
  if (STATUS_VALUES.includes(status)) {
    filters.push({ status: status as Prisma.BorrowRequestWhereInput["status"] });
  }

  const where: Prisma.BorrowRequestWhereInput = filters.length > 0 ? { AND: filters } : {};
  const scope: Prisma.BorrowRequestWhereInput = canManage ? {} : { requesterId: user.id };

  const [requests, total, scopeTotal, pending, out, returned] = await Promise.all([
    prisma.borrowRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        document: { select: { id: true, docNumber: true, title: true, status: true } },
        requester: { select: { name: true } },
        division: { select: { name: true } },
        physicalArchive: { select: { id: true, physicalCode: true } },
        record: { select: { dueAt: true, returnedAt: true, overdueFlag: true } },
      },
    }),
    prisma.borrowRequest.count({ where }),
    prisma.borrowRequest.count({ where: scope }),
    prisma.borrowRequest.count({ where: { AND: [scope, { status: "SUBMITTED" }] } }),
    prisma.borrowRequest.count({
      where: { AND: [scope, { status: { in: ["APPROVED", "HANDED_OVER", "OVERDUE"] } }] },
    }),
    prisma.borrowRequest.count({ where: { AND: [scope, { status: "RETURNED" }] } }),
  ]);

  const hasFilters = Boolean(q || status);
  const now = new Date();

  return (
    <div>
      <PageHeader
        title="Peminjaman Dokumen Asli"
        description="Ajukan, setujui, serah terima, dan kembalikan dokumen fisik dengan verifikasi kondisi. Staf hanya melihat pengajuannya sendiri."
        actions={
          <Link href="/borrowings/new" className={buttonVariants({ size: "sm" })}>
            <Plus /> Ajukan peminjaman
          </Link>
        }
      />

      {first(params.error) ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {first(params.error)}
        </Alert>
      ) : null}

      <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Total pengajuan", value: scopeTotal, icon: Handshake, tone: "bg-navy-50 text-navy-800" },
          { label: "Menunggu persetujuan", value: pending, icon: Hourglass, tone: "bg-sky-50 text-sky-700" },
          { label: "Aktif / dipinjam", value: out, icon: CalendarClock, tone: "bg-amber-50 text-amber-700" },
          { label: "Selesai dikembalikan", value: returned, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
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
          <form action="/borrowings" method="get" className="grid gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-8">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari nomor pengajuan, dokumen, atau pemohon…"
                className="pl-9"
                aria-label="Cari pengajuan peminjaman"
              />
            </div>
            <div className="md:col-span-3">
              <Select name="status" defaultValue={status} aria-label="Filter status">
                <option value="">Semua status</option>
                {STATUS_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {BORROW_STATUS_LABELS[value] ?? value}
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

      {requests.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title={hasFilters ? "Tidak ada pengajuan yang cocok" : "Belum ada pengajuan peminjaman"}
          description={
            hasFilters
              ? "Ubah kata kunci atau filter status."
              : "Buka arsip fisik yang tersedia, lalu ajukan peminjaman dokumen asli dengan alasan dan rentang tanggal."
          }
          action={
            <Link href="/borrowings/new" className={buttonVariants({ size: "sm" })}>
              <Plus /> Ajukan peminjaman
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-canvas/60">
                <TableHead>Pengajuan</TableHead>
                <TableHead className="hidden lg:table-cell">Pemohon</TableHead>
                <TableHead className="hidden md:table-cell">Periode</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden xl:table-cell">Batas kembali</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((request) => {
                const due = request.record?.dueAt;
                const isOverdue =
                  due && !request.record?.returnedAt && due.getTime() < now.getTime();
                return (
                  <TableRow key={request.id} className="group">
                    <TableCell className="min-w-[230px]">
                      <Link href={`/borrowings/${request.id}`} className="block">
                        <span className="font-medium text-navy-900 group-hover:text-accent-blue">
                          {request.requestNo}
                        </span>
                        <span className="mt-0.5 block max-w-[340px] truncate text-[12px] text-muted">
                          {request.document.docNumber} · {request.document.title}
                        </span>
                        <span className="mt-1 block text-[10.5px] text-slate-400">
                          {canViewBoxLocation(
                              user.role,
                              ["APPROVED", "HANDED_OVER", "OVERDUE"].includes(request.status),
                            )
                            ? request.physicalArchive.physicalCode
                            : maskPhysicalCode(request.physicalArchive.physicalCode)}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell className="hidden text-[12px] text-muted lg:table-cell">
                      {request.requester.name}
                      <span className="block text-[10.5px] text-slate-400">
                        {request.division.name}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-[11.5px] text-muted md:table-cell">
                      {formatDate(request.requestedFrom)} — {formatDate(request.requestedUntil)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusTone(request.status)}>
                        {BORROW_STATUS_LABELS[request.status] ?? request.status}
                      </Badge>
                      {isOverdue ? (
                        <Badge variant="danger" className="ml-1">
                          <TriangleAlert className="size-3" /> Lewat batas
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden text-[11.5px] xl:table-cell">
                      {due ? (
                        <span className={isOverdue ? "text-danger" : "text-navy-800"}>
                          {formatDate(due)}
                        </span>
                      ) : (
                        <span className="text-slate-400">Belum diserahkan</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/borrowings/${request.id}`}
                        className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-navy-50 hover:text-accent-blue"
                        aria-label={`Buka ${request.requestNo}`}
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
            Menampilkan {formatNumber(requests.length)} dari {formatNumber(total)} pengajuan
            {total > requests.length ? " (maksimal 100)" : ""}.
          </div>
        </Card>
      )}
    </div>
  );
}
