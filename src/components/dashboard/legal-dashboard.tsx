import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  FileSignature,
  Scale,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import {
  daysUntil,
  expiryLabel,
  expiryTone,
  formatNumber,
  formatRupiah,
  formatRupiahCompact,
  toNumber,
} from "@/lib/utils/format";
import {
  FOLLOW_UP_LABELS,
  expiryToneToBadge,
} from "@/lib/utils/labels";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const EXPOSURE_BUCKETS = ["H90", "H30", "OVERDUE"] as const;

export async function LegalDashboard({ user }: { user: CurrentUser }) {
  const [
    contractCount,
    permitCount,
    bucketGroups,
    followUpGroups,
    riskAggregate,
    followUpRows,
  ] = await Promise.all([
    prisma.document.count({ where: { deletedAt: null, category: { code: "KONTRAK" } } }),
    prisma.document.count({ where: { deletedAt: null, category: { code: "IZIN" } } }),
    prisma.contractMonitoring.groupBy({
      by: ["bucket"],
      where: { document: { deletedAt: null } },
      _count: { _all: true },
      _sum: { exposureValue: true },
    }),
    prisma.contractMonitoring.groupBy({
      by: ["followUpStatus"],
      where: { document: { deletedAt: null } },
      _count: { _all: true },
    }),
    prisma.contractMonitoring.aggregate({
      where: { isRevenueAtRisk: true, document: { deletedAt: null } },
      _sum: { exposureValue: true },
      _count: { _all: true },
    }),
    prisma.contractMonitoring.findMany({
      where: {
        bucket: { in: [...EXPOSURE_BUCKETS] },
        document: { deletedAt: null },
      },
      include: {
        document: { include: { category: true } },
        pic: { select: { name: true } },
      },
      orderBy: { document: { validUntil: "asc" } },
      take: 8,
    }),
  ]);

  const bucketMap = new Map(
    bucketGroups.map((group) => [
      group.bucket,
      { count: group._count._all, value: toNumber(group._sum.exposureValue) },
    ]),
  );

  const h90 = bucketMap.get("H90") ?? { count: 0, value: 0 };
  const h30 = bucketMap.get("H30") ?? { count: 0, value: 0 };
  const overdue = bucketMap.get("OVERDUE") ?? { count: 0, value: 0 };

  const contractExposure = h90.value + h30.value + overdue.value;
  const revenueAtRisk = toNumber(riskAggregate._sum.exposureValue);
  const riskDocumentCount = riskAggregate._count._all;

  const followUpMap = new Map<string, number>(
    followUpGroups.map((group) => [String(group.followUpStatus), group._count._all]),
  );
  const followUpTotal = followUpGroups.reduce((total, group) => total + group._count._all, 0);

  return (
    <div>
      <PageHeader
        title={`Portofolio legal, ${user.name.split(" ")[0]}`}
        description="Kontrak dan izin yang Anda kelola."
        actions={
          <Link href="/documents" className={buttonVariants({ size: "sm" })}>
            <FileSignature /> Kontrak & izin
          </Link>
        }
      />

      <section className="animate-fade-up grid grid-cols-2 gap-3 xl:grid-cols-4" style={{ animationDelay: "60ms" }}>
        <StatCard
          label="Total kontrak"
          value={formatNumber(contractCount)}
          hint="Kategori Kontrak"
          icon={FileSignature}
          tone="navy"
          href="/documents"
        />
        <StatCard
          label="Total izin"
          value={formatNumber(permitCount)}
          hint="Dihitung per dokumen, bukan Rupiah"
          icon={Scale}
          tone="blue"
          href="/documents"
        />
        <StatCard
          label="Jatuh tempo H-90"
          value={formatNumber(h90.count)}
          hint={`Eksposur ${formatRupiahCompact(h90.value)}`}
          icon={CalendarClock}
          tone="amber"
          href="/monitoring"
        />
        <StatCard
          label="Jatuh tempo H-30"
          value={formatNumber(h30.count)}
          hint={`Eksposur ${formatRupiahCompact(h30.value)}`}
          icon={AlertTriangle}
          tone="red"
          href="/monitoring"
        />
      </section>

      <section className="animate-fade-up mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" style={{ animationDelay: "120ms" }}>
        <StatCard
          label="Overdue"
          value={formatNumber(overdue.count)}
          hint="Sudah melewati tanggal berlaku"
          icon={ShieldAlert}
          tone="red"
          href="/monitoring"
        />
        <StatCard
          label="Contract Exposure"
          value={formatRupiahCompact(contractExposure)}
          hint="Nilai kontrak H-90 + H-30 + overdue"
          icon={TrendingUp}
          tone="navy"
        />
        <StatCard
          label="Revenue at Risk"
          value={formatRupiahCompact(revenueAtRisk)}
          hint={`${formatNumber(riskDocumentCount)} kontrak belum ditindaklanjuti`}
          icon={ShieldAlert}
          tone="red"
          emphasis
        />
        <StatCard
          label="Sudah diperpanjang"
          value={formatNumber(followUpMap.get("BERHASIL_DIPERPANJANG") ?? 0)}
          hint="Tindak lanjut selesai"
          icon={FileSignature}
          tone="emerald"
          href="/monitoring"
        />
      </section>

      <section className="animate-fade-up mt-4 grid gap-4 lg:grid-cols-3" style={{ animationDelay: "180ms" }}>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Dokumen yang perlu ditindaklanjuti</CardTitle>
            <CardDescription>
              Diurutkan dari tanggal berlaku terdekat.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {followUpRows.length === 0 ? (
              <p className="px-5 pb-4 text-[13px] text-muted">
                Tidak ada kontrak atau izin pada rentang H-90 / H-30 / overdue.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Dokumen</TableHead>
                    <TableHead>Berlaku s.d.</TableHead>
                    <TableHead className="text-right">Nilai</TableHead>
                    <TableHead className="pr-5">Tindak lanjut</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {followUpRows.map((row) => {
                    const remaining = daysUntil(row.document.validUntil);
                    const tone = expiryTone(remaining);
                    return (
                      <TableRow key={row.id}>
                        <TableCell className="pl-5">
                          <p className="max-w-[260px] truncate text-[12.5px] font-medium text-navy-900">
                            {row.document.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {row.document.docNumber} · {row.document.category.name} · PIC{" "}
                            {row.pic?.name ?? "—"}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge variant={expiryToneToBadge(tone)}>{expiryLabel(remaining)}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right text-[12px] tabular text-navy-900">
                          {row.document.contractValue
                            ? formatRupiah(row.document.contractValue)
                            : `${formatNumber(1)} dokumen`}
                        </TableCell>
                        <TableCell className="pr-5">
                          <Badge
                            variant={
                              row.followUpStatus === "BERHASIL_DIPERPANJANG"
                                ? "success"
                                : row.followUpStatus === "TIDAK_DIPERPANJANG"
                                  ? "danger"
                                  : row.followUpStatus === "BELUM_DITINDAKLANJUTI"
                                    ? "outline"
                                    : "info"
                            }
                          >
                            {FOLLOW_UP_LABELS[row.followUpStatus] ?? row.followUpStatus}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Contract Exposure vs Revenue at Risk</CardTitle>
              <CardDescription>Dua angka ini tidak boleh disamakan.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Contract Exposure
                </p>
                <p className="mt-0.5 font-display text-xl font-semibold tabular text-navy-900">
                  {formatRupiah(contractExposure)}
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                  Total nilai kontrak yang mendekati atau melewati masa berlaku. Belum tentu
                  menimbulkan kerugian.
                </p>
              </div>
              <div className="border-t border-line pt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  Revenue at Risk
                </p>
                <p className="mt-0.5 font-display text-xl font-semibold tabular text-danger">
                  {formatRupiah(revenueAtRisk)}
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                  Subset kontrak yang belum ditindaklanjuti dan berpotensi gagal diperpanjang.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Status tindak lanjut</CardTitle>
              <CardDescription>{formatNumber(followUpTotal)} kontrak/izin termonitor.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.entries(FOLLOW_UP_LABELS).map(([key, label]) => {
                const value = followUpMap.get(key) ?? 0;
                const width = followUpTotal > 0 ? Math.round((value / followUpTotal) * 100) : 0;
                return (
                  <div key={key}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[11.5px] text-navy-800">{label}</p>
                      <p className="text-[11.5px] font-semibold tabular text-navy-900">{value}</p>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={
                          key === "BERHASIL_DIPERPANJANG"
                            ? "h-full rounded-full bg-emerald-500"
                            : key === "TIDAK_DIPERPANJANG"
                              ? "h-full rounded-full bg-red-500"
                              : key === "BELUM_DITINDAKLANJUTI"
                                ? "h-full rounded-full bg-amber-400"
                                : "h-full rounded-full bg-sky-400"
                        }
                        style={{ width: `${width}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
