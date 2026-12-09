import Link from "next/link";
import type { Prisma } from "@prisma/client";
import {
  AlertTriangle,
  CalendarClock,
  Filter,
  Gauge,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { runMonitoringAction, updateFollowUpAction } from "@/lib/actions/monitoring";
import { BUCKET_LABELS, daysUntilDate } from "@/lib/services/monitoring";
import { FOLLOW_UP_LABELS } from "@/lib/utils/labels";
import { formatDate, formatNumber, formatRupiah, formatRupiahCompact, toNumber } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Monitoring Kontrak" };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function bucketTone(bucket: string) {
  if (bucket === "OVERDUE") return "danger" as const;
  if (bucket === "H30") return "warning" as const;
  if (bucket === "H90") return "info" as const;
  if (bucket === "RENEWED") return "success" as const;
  if (bucket === "IN_PROGRESS") return "teal" as const;
  return "outline" as const;
}

const BUCKET_VALUES = ["NONE", "H90", "H30", "OVERDUE", "RENEWED", "IN_PROGRESS"];
const FOLLOW_UP_VALUES = [
  "BELUM_DITINDAKLANJUTI",
  "DALAM_PROSES",
  "MENUNGGU_PERSETUJUAN",
  "BERHASIL_DIPERPANJANG",
  "TIDAK_DIPERPANJANG",
];

export default async function MonitoringPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireUser();
  if (!can(user.role, "monitoring.view")) redirect("/forbidden");

  const params = await searchParams;
  const q = first(params.q).trim();
  const bucket = first(params.bucket);
  const followUp = first(params.followUp);

  const filters: Prisma.ContractMonitoringWhereInput[] = [
    { document: { deletedAt: null } },
  ];
  if (q) {
    filters.push({
      OR: [
        { document: { docNumber: { contains: q } } },
        { document: { title: { contains: q } } },
      ],
    });
  }
  if (BUCKET_VALUES.includes(bucket)) {
    filters.push({ bucket: bucket as Prisma.ContractMonitoringWhereInput["bucket"] });
  }
  if (FOLLOW_UP_VALUES.includes(followUp)) {
    filters.push({
      followUpStatus: followUp as Prisma.ContractMonitoringWhereInput["followUpStatus"],
    });
  }

  const records = await prisma.contractMonitoring.findMany({
    where: { AND: filters },
    orderBy: [{ bucket: "asc" }, { document: { validUntil: "asc" } }],
    include: {
      document: {
        select: {
          id: true,
          docNumber: true,
          title: true,
          validUntil: true,
          contractValue: true,
          category: { select: { name: true, code: true } },
          division: { select: { name: true } },
        },
      },
      pic: { select: { name: true } },
    },
  });

  const all = await prisma.contractMonitoring.findMany({
    where: { document: { deletedAt: null } },
    select: {
      bucket: true,
      exposureValue: true,
      isRevenueAtRisk: true,
      document: { select: { category: { select: { code: true } } } },
    },
  });

  const sum = (rows: typeof all) =>
    rows.reduce((total, row) => total + toNumber(row.exposureValue), 0);

  const exposure = sum(all.filter((row) => ["H90", "H30", "OVERDUE"].includes(row.bucket)));
  const h90 = sum(all.filter((row) => row.bucket === "H90"));
  const h30 = sum(all.filter((row) => row.bucket === "H30"));
  const overdue = sum(all.filter((row) => row.bucket === "OVERDUE"));
  const atRisk = sum(all.filter((row) => row.isRevenueAtRisk));
  const permitCount = all.filter((row) => row.document.category.code === "IZIN").length;

  const canRun = ["ADMIN_KEARSIPAN", "MANAGER"].includes(user.role);
  const hasFilters = Boolean(q || bucket || followUp);

  return (
    <div>
      <PageHeader
        title="Monitoring Kontrak"
        description="Masa berlaku kontrak dan izin: H-90, H-30, lewat tempo, serta tindak lanjut perpanjangan. Revenue at Risk dihitung terpisah dari Contract Exposure."
        actions={
          canRun ? (
            <form action={runMonitoringAction}>
              <Button type="submit" size="sm">
                <RefreshCw /> Periksa ulang sekarang
              </Button>
            </form>
          ) : undefined
        }
      />

      {first(params.ran) === "1" ? (
        <Alert tone="success" title="Pemeriksaan selesai" className="mb-4">
          {first(params.changed) || "0"} dokumen berubah bucket. Notifikasi dikirim ke PIC untuk
          kontrak H-90/H-30/lewat tempo.
        </Alert>
      ) : null}
      {first(params.updated) === "1" ? (
        <Alert tone="success" title="Tindak lanjut diperbarui" className="mb-4">
          Perubahan status tindak lanjut tercatat di audit log.
        </Alert>
      ) : null}
      {first(params.error) ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {first(params.error)}
        </Alert>
      ) : null}

      <section className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          {
            label: "Contract Exposure",
            value: formatRupiahCompact(exposure),
            hint: "Nilai kontrak H-90/H-30/lewat tempo",
            icon: Wallet,
            tone: "bg-navy-50 text-navy-800",
          },
          {
            label: "Revenue at Risk",
            value: formatRupiahCompact(atRisk),
            hint: "Belum ditindaklanjuti tuntas",
            icon: ShieldAlert,
            tone: "bg-red-50 text-red-700",
          },
          {
            label: "H-30 / Lewat tempo",
            value: `${formatRupiahCompact(h30)} / ${formatRupiahCompact(overdue)}`,
            hint: `H-90: ${formatRupiahCompact(h90)}`,
            icon: AlertTriangle,
            tone: "bg-amber-50 text-amber-700",
          },
          {
            label: "Dokumen izin",
            value: formatNumber(permitCount),
            hint: "Tanpa nilai kontrak dihitung per dokumen",
            icon: TrendingUp,
            tone: "bg-teal-50 text-teal-700",
          },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${stat.tone}`}>
                <stat.icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] text-muted">{stat.label}</p>
                <p className="truncate font-display text-[15px] font-semibold text-navy-900 tabular">
                  {stat.value}
                </p>
                <p className="truncate text-[9.5px] text-slate-400">{stat.hint}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card className="mb-4">
        <CardContent className="p-4">
          <form action="/monitoring" method="get" className="grid gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari nomor atau nama dokumen…"
                className="pl-9"
                aria-label="Cari kontrak"
              />
            </div>
            <div className="md:col-span-3">
              <Select name="bucket" defaultValue={bucket} aria-label="Filter bucket">
                <option value="">Semua bucket</option>
                {BUCKET_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {BUCKET_LABELS[value] ?? value}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select name="followUp" defaultValue={followUp} aria-label="Filter tindak lanjut">
                <option value="">Semua tindak lanjut</option>
                {FOLLOW_UP_VALUES.map((value) => (
                  <option key={value} value={value}>
                    {FOLLOW_UP_LABELS[value] ?? value}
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

      {records.length === 0 ? (
        <EmptyState
          icon={Gauge}
          title={hasFilters ? "Tidak ada kontrak yang cocok" : "Belum ada data monitoring"}
          description={
            hasFilters
              ? "Ubah kata kunci atau filter bucket."
              : "Jalankan pemeriksaan untuk mengisi bucket dari tanggal berlaku dokumen."
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-canvas/60">
                <TableHead>Dokumen</TableHead>
                <TableHead className="hidden md:table-cell">Masa berlaku</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Nilai / risiko</TableHead>
                <TableHead className="min-w-[190px]">Tindak lanjut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((record) => {
                const days = daysUntilDate(record.document.validUntil);
                return (
                  <TableRow key={record.id}>
                    <TableCell className="min-w-[220px]">
                      <Link
                        href={`/documents/${record.document.id}`}
                        className="font-medium text-navy-900 hover:text-accent-blue"
                      >
                        {record.document.docNumber}
                      </Link>
                      <span className="mt-0.5 block max-w-[320px] truncate text-[11.5px] text-muted">
                        {record.document.title}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-slate-400">
                        {record.document.category.name} · {record.document.division.name} · PIC{" "}
                        {record.pic?.name ?? "—"}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <span className="text-[12px] text-navy-800">
                        {formatDate(record.document.validUntil)}
                      </span>
                      {days !== null ? (
                        <span
                          className={
                            days < 0
                              ? "mt-0.5 block text-[10.5px] font-medium text-danger"
                              : days <= 30
                                ? "mt-0.5 block text-[10.5px] font-medium text-amber-700"
                                : "mt-0.5 block text-[10.5px] text-muted"
                          }
                        >
                          {days < 0 ? `Lewat ${Math.abs(days)} hari` : `H-${days}`}
                        </span>
                      ) : (
                        <span className="mt-0.5 block text-[10.5px] text-muted">Tanpa tanggal</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={bucketTone(record.bucket)}>
                        {BUCKET_LABELS[record.bucket] ?? record.bucket}
                      </Badge>
                      {record.isRevenueAtRisk ? (
                        <Badge variant="danger" className="ml-1">
                          At risk
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="text-[12px] font-medium text-navy-900 tabular">
                        {formatRupiah(record.exposureValue)}
                      </span>
                      <span className="mt-0.5 block text-[10px] text-slate-400">
                        {record.document.contractValue
                          ? "Nilai kontrak"
                          : "Tanpa nilai kontrak"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <form action={updateFollowUpAction} className="flex items-center gap-1.5">
                        <input type="hidden" name="id" value={record.id} />
                        <Select
                          name="followUpStatus"
                          defaultValue={record.followUpStatus}
                          aria-label="Status tindak lanjut"
                          className="h-9 text-[11.5px]"
                        >
                          {FOLLOW_UP_VALUES.map((value) => (
                            <option key={value} value={value}>
                              {FOLLOW_UP_LABELS[value] ?? value}
                            </option>
                          ))}
                        </Select>
                        <Button
                          type="submit"
                          size="sm"
                          variant="outline"
                          aria-label="Simpan tindak lanjut"
                          className="shrink-0 px-2"
                        >
                          <CalendarClock className="size-3.5" />
                        </Button>
                      </form>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="border-t border-line px-4 py-3 text-[11.5px] text-muted">
            Menampilkan {formatNumber(records.length)} dokumen termonitor.
          </div>
        </Card>
      )}

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Gauge className="size-4 text-teal" /> Contract Exposure ≠ Revenue at Risk
          </CardTitle>
          <CardDescription>Dua angka ini sengaja dipisahkan.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5 text-[11.5px] leading-relaxed text-muted">
          <p>
            <b>Contract Exposure</b> menjumlahkan nilai kontrak yang masuk H-90, H-30, atau lewat
            tempo. Ini besaran nilai yang <i>terpapar</i>, bukan kerugian.
          </p>
          <p>
            <b>Revenue at Risk</b> hanya menghitung yang belum ditindaklanjuti tuntas (belum
            diperpanjang / belum diputuskan). Keterlambatan tidak otomatis berarti kerugian.
          </p>
          <p>
            Dokumen izin yang tidak punya nilai kontrak dihitung sebagai jumlah dokumen, bukan
            Rupiah.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
