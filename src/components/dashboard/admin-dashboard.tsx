import Link from "next/link";
import {
  Activity,
  Archive,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  FileStack,
  FolderOpen,
  Handshake,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import type { DashboardWidget } from "@/lib/dashboard-widgets";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/utils/format";
import { actionLabel } from "@/lib/utils/labels";
import { BUCKET_LABELS } from "@/lib/services/monitoring";
import { cn } from "@/lib/utils/cn";
import { ExpiryChart, type ExpiryDatum } from "@/components/charts/expiry-chart";
import { UploadTrendChart } from "@/components/charts/upload-trend-chart";
import { DashboardSettings } from "@/components/dashboard/dashboard-settings";
import { PageHeader } from "@/components/shared/page-header";
import { PrintButton } from "@/components/shared/print-button";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function percentage(part: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((part / total) * 100);
}

const RANGE_OPTIONS = [30, 90, 180, 365] as const;

export async function AdminDashboard({
  user,
  range = null,
  widgets,
}: {
  user: CurrentUser;
  range?: number | null;
  widgets: DashboardWidget[];
}) {
  const now = new Date();
  const in90 = new Date(now);
  in90.setDate(in90.getDate() + 90);
  const rangeStart = range ? new Date(now.getTime() - range * 86_400_000) : null;
  const trendStart = rangeStart ?? new Date(now.getTime() - 365 * 86_400_000);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const isAdmin = user.role === "ADMIN_KEARSIPAN";
  const visible = new Set<DashboardWidget>(widgets);
  const show = (key: DashboardWidget) => visible.has(key);
  const inRange = <T extends Record<string, unknown>>(where: T): T =>
    rangeStart ? ({ ...where, createdAt: { gte: rangeStart } } as T) : where;

  const [
    totalDocuments,
    digitalDocuments,
    physicalArchives,
    pendingVerification,
    borrowed,
    expiringSoon,
    unindexed,
    integrityGroups,
    recentActivity,
    docsInTrend,
    thisMonthUploads,
    lastMonthUploads,
    pendingRegistrations,
    lastBackup,
    activeUsers,
    expiryGroups,
  ] = await Promise.all([
    prisma.document.count({ where: inRange({ deletedAt: null }) }),
    prisma.document.count({ where: inRange({ deletedAt: null, versions: { some: {} } }) }),
    prisma.physicalArchive.count({ where: inRange({ deletedAt: null }) }),
    prisma.document.count({
      where: {
        deletedAt: null,
        status: "PENDING_VERIFICATION",
        ...(rangeStart ? { approvals: { some: { submittedAt: { gte: rangeStart } } } } : {}),
      },
    }),
    prisma.borrowRequest.count({
      where: {
        status: { in: ["HANDED_OVER", "OVERDUE"] },
        ...(rangeStart ? { record: { handoverAt: { gte: rangeStart } } } : {}),
      },
    }),
    prisma.document.count({ where: { deletedAt: null, validUntil: { gte: now, lte: in90 } } }),
    prisma.document.count({ where: inRange({ deletedAt: null, versions: { none: {} } }) }),
    prisma.documentHash.groupBy({
      by: ["verifyStatus"],
      where: rangeStart ? { createdAt: { gte: rangeStart } } : {},
      _count: { _all: true },
    }),
    prisma.auditLog.findMany({
      where: rangeStart ? { createdAt: { gte: rangeStart } } : {},
      take: 7,
      orderBy: { id: "desc" },
      include: { actor: { select: { name: true } } },
    }),
    prisma.document.findMany({
      where: { deletedAt: null, createdAt: { gte: trendStart } },
      select: { createdAt: true },
    }),
    prisma.document.count({ where: { deletedAt: null, createdAt: { gte: monthStart } } }),
    prisma.document.count({
      where: { deletedAt: null, createdAt: { gte: lastMonthStart, lt: monthStart } },
    }),
    prisma.user.count({ where: { deletedAt: null, pendingApproval: true } }),
    prisma.backupRecord.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.user.count({ where: { isActive: true, deletedAt: null } }),
    prisma.contractMonitoring.groupBy({
      by: ["bucket"],
      where: { document: { deletedAt: null } },
      _count: { _all: true },
    }),
  ]);

  const integrity = { VALID: 0, INVALID: 0, UNVERIFIED: 0 };
  for (const group of integrityGroups) {
    integrity[group.verifyStatus] = group._count._all;
  }
  const integrityTotal = integrity.VALID + integrity.INVALID + integrity.UNVERIFIED;

  // Tren unggahan per bulan pada rentang terpilih.
  const buckets: { key: string; label: string }[] = [];
  const cursor = new Date(trendStart.getFullYear(), trendStart.getMonth(), 1);
  const endMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  while (cursor <= endMonth && buckets.length < 15) {
    buckets.push({
      key: `${cursor.getFullYear()}-${cursor.getMonth()}`,
      label: cursor.toLocaleDateString("id-ID", { month: "short" }),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  const bucketCounts = new Map(buckets.map((bucket) => [bucket.key, 0]));
  for (const doc of docsInTrend) {
    const key = `${doc.createdAt.getFullYear()}-${doc.createdAt.getMonth()}`;
    if (bucketCounts.has(key)) bucketCounts.set(key, (bucketCounts.get(key) ?? 0) + 1);
  }
  const trendData = buckets.map((bucket) => ({
    label: bucket.label,
    value: bucketCounts.get(bucket.key) ?? 0,
  }));
  const spark = trendData.map((datum) => datum.value);

  const uploadDelta =
    lastMonthUploads === 0
      ? thisMonthUploads > 0
        ? 100
        : 0
      : Math.round(((thisMonthUploads - lastMonthUploads) / lastMonthUploads) * 100);

  const expiryOrder = ["OVERDUE", "H30", "H90", "IN_PROGRESS", "RENEWED", "NONE"];
  const expiryCounts = new Map(expiryGroups.map((group) => [group.bucket, group._count._all]));
  const expiryData: ExpiryDatum[] = expiryOrder
    .map((bucket) => ({
      bucket,
      name: BUCKET_LABELS[bucket] ?? bucket,
      value: expiryCounts.get(bucket as (typeof expiryGroups)[number]["bucket"]) ?? 0,
    }))
    .filter((datum) => datum.value > 0);

  const periodLabel = range ? `${range} hari terakhir` : "keseluruhan";
  const periodHint = range ? "periode" : undefined;

  const secondary = [
    { label: "Arsip fisik", value: formatNumber(physicalArchives), icon: Archive, href: "/physical" },
    { label: "Belum terindeks", value: formatNumber(unindexed), icon: Activity, href: "/documents?file=none" },
    {
      label: "Integritas valid",
      value: `${percentage(integrity.VALID, integrityTotal)}%`,
      icon: ShieldCheck,
      href: "/audit-logs",
    },
    {
      label: "Pengguna aktif",
      value: formatNumber(activeUsers),
      icon: UserPlus,
      href: isAdmin ? "/settings/users" : undefined,
    },
    {
      label: "Pendaftaran baru",
      value: formatNumber(pendingRegistrations),
      icon: UserCheck,
      href: isAdmin ? "/settings/users" : undefined,
    },
  ];

  return (
    <div>
      <PageHeader
        title={`Selamat datang, ${user.name.split(" ")[0]}`}
        description={`Ringkasan arsip fisik dan digital · periode ${periodLabel} · diperbarui ${formatDateTime(now)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DashboardSettings visible={widgets} />
            <PrintButton />
            <Link href="/documents" className={buttonVariants({ size: "sm" })}>
              <FolderOpen /> Kelola arsip
            </Link>
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[10.5px] font-medium uppercase tracking-wide text-muted">
          Periode
        </span>
        {(RANGE_OPTIONS as readonly number[]).map((option) => (
          <Link
            key={option}
            href={`/dashboard?range=${option}`}
            className={
              option === range
                ? "rounded-full bg-navy-900 px-2.5 py-1 text-[10.5px] font-medium text-white"
                : "rounded-full border border-line px-2.5 py-1 text-[10.5px] text-muted transition-colors hover:border-navy-200 hover:bg-navy-50"
            }
          >
            {option === 365 ? "1 tahun" : `${option} hari`}
          </Link>
        ))}
        <Link
          href="/dashboard"
          className={
            range === null
              ? "rounded-full bg-navy-900 px-2.5 py-1 text-[10.5px] font-medium text-white"
              : "rounded-full border border-line px-2.5 py-1 text-[10.5px] text-muted transition-colors hover:border-navy-200 hover:bg-navy-50"
          }
        >
          Semua
        </Link>
      </div>

      {show("kpi") ? (
        <section
          className="animate-fade-up grid grid-cols-2 gap-3 xl:grid-cols-4"
          style={{ animationDelay: "60ms" }}
        >
          <StatCard
            label="Total dokumen"
            value={totalDocuments}
            hint={`${formatNumber(digitalDocuments)} memiliki berkas digital`}
            icon={FileStack}
            tone="navy"
            href="/documents"
            trend={{ value: uploadDelta }}
            spark={spark}
          />
          <StatCard
            label="Menunggu verifikasi"
            value={pendingVerification}
            hint={periodHint ? "Diajukan dalam periode" : "Perlu keputusan Admin"}
            icon={BadgeCheck}
            tone="amber"
            href="/approvals"
          />
          <StatCard
            label="Sedang dipinjam"
            value={borrowed}
            hint={periodHint ? "Diserahkan dalam periode" : "Dokumen asli keluar dari boks"}
            icon={Handshake}
            tone="teal"
            href="/borrowings?status=HANDED_OVER"
          />
          <StatCard
            label="Mendekati kedaluwarsa"
            value={expiringSoon}
            hint="Kontrak/izin ≤ 90 hari (saat ini)"
            icon={CalendarClock}
            tone="red"
            href="/monitoring?bucket=H90"
          />
        </section>
      ) : null}

      {show("secondary") ? (
        <Card className="animate-fade-up mt-3 overflow-hidden" style={{ animationDelay: "120ms" }}>
          <div className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 xl:grid-cols-5">
            {secondary.map((item) => {
              const Icon = item.icon;
              const body = (
                <>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-canvas text-navy-700 transition-colors group-hover:bg-navy-50">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-[17px] font-semibold leading-tight text-navy-900 tabular">
                      {item.value}
                    </span>
                    <span className="block truncate text-[10.5px] text-muted">{item.label}</span>
                  </span>
                </>
              );
              const className =
                "group flex items-center gap-2.5 bg-surface px-3.5 py-3 transition-colors hover:bg-navy-50/60";
              return item.href ? (
                <Link key={item.label} href={item.href} className={className}>
                  {body}
                </Link>
              ) : (
                <div key={item.label} className={className}>
                  {body}
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      {show("charts") ? (
        <section
          className="animate-fade-up mt-4 grid gap-4 lg:grid-cols-3"
          style={{ animationDelay: "180ms" }}
        >
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Tren unggahan dokumen</CardTitle>
              <CardDescription>
                {trendData.length} bulan terakhir ·{" "}
                {formatNumber(trendData.reduce((sum, datum) => sum + datum.value, 0))} dokumen
              </CardDescription>
            </CardHeader>
            <CardContent>
              <UploadTrendChart data={trendData} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Masa berlaku kontrak</CardTitle>
              <CardDescription>Distribusi bucket monitoring.</CardDescription>
            </CardHeader>
            <CardContent>
              <ExpiryChart data={expiryData} />
            </CardContent>
          </Card>
        </section>
      ) : null}

      {show("activity") || show("integrity") ? (
        <section
          className="animate-fade-up mt-4 grid gap-4 lg:grid-cols-3"
          style={{ animationDelay: "240ms" }}
        >
          {show("activity") ? (
            <Card className={show("integrity") ? "lg:col-span-2" : "lg:col-span-3"}>
              <CardHeader className="flex-row items-start justify-between">
                <div>
                  <CardTitle>Aktivitas terbaru</CardTitle>
                  <CardDescription>Audit log ber-hash-chain.</CardDescription>
                </div>
                <Link
                  href="/audit-logs"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-blue hover:underline"
                >
                  Lihat semua <ArrowRight className="size-3" />
                </Link>
              </CardHeader>
              <CardContent className="px-0">
                {recentActivity.length === 0 ? (
                  <p className="px-5 pb-4 text-[13px] text-muted">Belum ada aktivitas tercatat.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="pl-5">Aktivitas</TableHead>
                        <TableHead>Pelaku</TableHead>
                        <TableHead className="pr-5 text-right">Waktu</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {recentActivity.map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell className="pl-5">
                            <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-navy-900">
                              <span
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  activityTone(entry.action),
                                )}
                              />
                              {actionLabel(entry.action)}
                            </p>
                            {entry.description ? (
                              <p className="mt-0.5 max-w-md truncate text-[11.5px] text-muted">
                                {entry.description}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-[12px] text-navy-800">
                            {entry.actor?.name ?? entry.actorLabel ?? "Sistem"}
                          </TableCell>
                          <TableCell className="pr-5 text-right text-[11.5px] text-muted">
                            {formatRelative(entry.createdAt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          ) : null}

          {show("integrity") ? (
            <Card>
              <CardHeader>
                <CardTitle>Status integritas</CardTitle>
                <CardDescription>Checksum SHA-256 per versi.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-4">
                  <div className="relative shrink-0">
                    <IntegrityDonut
                      valid={integrity.VALID}
                      invalid={integrity.INVALID}
                      unverified={integrity.UNVERIFIED}
                    />
                    <div className="absolute inset-0 grid place-items-center text-center">
                      <div>
                        <p className="font-display text-xl font-semibold leading-none text-navy-900 tabular">
                          {percentage(integrity.VALID, integrityTotal)}%
                        </p>
                        <p className="mt-0.5 text-[9px] text-muted">valid</p>
                      </div>
                    </div>
                  </div>
                  <ul className="min-w-0 flex-1 space-y-2.5">
                    {[
                      { key: "VALID", label: "Valid", value: integrity.VALID, dot: "bg-emerald-500", text: "text-emerald-700" },
                      { key: "INVALID", label: "Tidak valid", value: integrity.INVALID, dot: "bg-red-500", text: "text-red-700" },
                      { key: "UNVERIFIED", label: "Belum dicek", value: integrity.UNVERIFIED, dot: "bg-slate-400", text: "text-slate-600" },
                    ].map((row) => (
                      <li key={row.key} className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="flex items-center gap-1.5 text-muted">
                          <span className={cn("size-2 rounded-full", row.dot)} />
                          {row.label}
                        </span>
                        <span className={cn("font-semibold tabular", row.text)}>
                          {formatNumber(row.value)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </section>
      ) : null}

      {show("notes") ? (
        <Card className="animate-fade-up mt-4" style={{ animationDelay: "300ms" }}>
          <CardContent className="divide-y divide-line p-0">
            <div className="flex items-start gap-2.5 px-4 py-3">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <p className="text-[12px] leading-relaxed text-navy-800">
                <span className="font-semibold">{pendingVerification} dokumen</span> menunggu
                verifikasi.
              </p>
            </div>
            <div className="flex items-start gap-2.5 px-4 py-3">
              <Archive className="mt-0.5 size-4 shrink-0 text-sky-600" />
              <p className="text-[12px] leading-relaxed text-navy-800">
                <span className="font-semibold">{borrowed} dokumen asli</span> sedang dipinjam.
              </p>
            </div>
            <div className="flex items-start gap-2.5 px-4 py-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-navy-700" />
              <p className="text-[12px] leading-relaxed text-navy-800">
                Backup terakhir:{" "}
                <span className="font-semibold">
                  {lastBackup ? formatRelative(lastBackup.createdAt) : "belum pernah"}
                </span>
                .
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

/** Warna titik untuk jenis aktivitas pada feed audit. */
function activityTone(action: string): string {
  if (action.startsWith("BORROW")) return "bg-amber-500";
  if (action.startsWith("USER")) return "bg-teal-500";
  if (action.includes("DENIED") || action.includes("FAILED")) return "bg-red-500";
  if (action.startsWith("DOCUMENT") || action === "HASH_VERIFIED") return "bg-sky-500";
  return "bg-navy-400";
}

/** Donat komposisi status integritas (SVG, tanpa dependensi). */
function IntegrityDonut({
  valid,
  invalid,
  unverified,
}: {
  valid: number;
  invalid: number;
  unverified: number;
}) {
  const total = Math.max(1, valid + invalid + unverified);
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const segments = [
    { value: valid, color: "#10b981" },
    { value: invalid, color: "#ef4444" },
    { value: unverified, color: "#94a3b8" },
  ];

  let offset = 0;
  return (
    <svg viewBox="0 0 100 100" className="size-[112px] -rotate-90" aria-hidden="true">
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        stroke="var(--color-line)"
        strokeWidth="11"
      />
      {segments.map((segment, index) => {
        const length = (segment.value / total) * circumference;
        const circle = (
          <circle
            key={index}
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={segment.color}
            strokeWidth="11"
            strokeDasharray={`${length} ${circumference - length}`}
            strokeDashoffset={-offset}
          />
        );
        offset += length;
        return circle;
      })}
    </svg>
  );
}
