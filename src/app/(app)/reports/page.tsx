import Link from "next/link";
import {
  Archive,
  Boxes,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Handshake,
  MapPin,
  ScrollText,
  ShieldAlert,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import { REPORTS, isReportKey, loadReport, type ReportKey } from "@/lib/reports";
import { formatNumber } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Laporan" };
export const dynamic = "force-dynamic";

const ICONS: Record<ReportKey, LucideIcon> = {
  documents: FileText,
  digital: Archive,
  physical: Boxes,
  categories: FolderTree,
  locations: MapPin,
  borrowings: Handshake,
  returns: Undo2,
  expired: ShieldAlert,
  "revenue-risk": FileBarChart2,
  audit: ScrollText,
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const user = await requireUser();
  if (!can(user.role, "report.view")) {
    return (
      <Alert tone="danger" title="Tidak berwenang">
        Role Anda tidak memiliki akses laporan.
      </Alert>
    );
  }

  const query = await searchParams;
  const requested = query.type ?? "documents";
  const type: ReportKey = isReportKey(requested) ? requested : "documents";
  const definition = REPORTS[type];

  const canAudit = can(user.role, "audit.view");
  const allowed = !definition.adminOnly || canAudit;

  const rows = allowed ? await loadReport(type, { role: user.role }) : [];
  const preview = rows.slice(0, 15);
  const entries = Object.values(REPORTS).filter((report) => !report.adminOnly || canAudit);

  return (
    <div>
      <PageHeader
        title="Laporan"
        description="Laporan arsip digital & fisik, lokasi, peminjaman, dokumen kedaluwarsa, revenue at risk, dan audit log. Ekspor PDF dan Excel (CSV)."
      />

      <Alert tone="info" title="Data ilustrasi" className="mb-4">
        Seluruh angka berasal dari database demo. Ekspor Excel memakai CSV bertanda BOM yang dapat
        dibuka langsung di Excel/LibreOffice.
      </Alert>

      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Jenis laporan</CardTitle>
            <CardDescription>{entries.length} laporan tersedia untuk role Anda.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {entries.map((report) => {
              const Icon = ICONS[report.key];
              const active = report.key === type;
              return (
                <Link
                  key={report.key}
                  href={`/reports?type=${report.key}`}
                  className={
                    active
                      ? "flex items-center gap-2 rounded-lg bg-navy-900 px-2.5 py-2 text-[12px] font-medium text-white"
                      : "flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] text-navy-800 hover:bg-navy-50"
                  }
                >
                  <Icon className={active ? "size-3.5 text-teal" : "size-3.5 text-muted"} />
                  <span className="min-w-0 flex-1 truncate">{report.title}</span>
                </Link>
              );
            })}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2">
                  {definition.title}
                  {definition.adminOnly ? <Badge variant="danger">Admin</Badge> : null}
                </CardTitle>
                <CardDescription>{definition.description}</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`/api/reports/export?type=${type}&format=csv`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <FileSpreadsheet /> Excel (CSV)
                </a>
                <a
                  href={`/api/reports/export?type=${type}&format=pdf`}
                  className={buttonVariants({ size: "sm" })}
                >
                  <Download /> Ekspor PDF
                </a>
              </div>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              <div className="mb-2 flex items-center justify-between px-5 text-[11px] text-muted">
                <span>Pratinjau {formatNumber(preview.length)} dari {formatNumber(rows.length)} baris</span>
                <span className="hidden sm:inline">Ekspor berisi seluruh baris.</span>
              </div>

              <div className="max-h-[520px] overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-canvas/60">
                      {definition.columns.map((column) => (
                        <TableHead key={column.key} className="whitespace-nowrap">
                          {column.label}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.map((row, index) => (
                      <TableRow key={index}>
                        {definition.columns.map((column) => (
                          <TableCell
                            key={column.key}
                            className="max-w-[280px] truncate text-[11.5px] text-navy-800"
                            title={row[column.key] ?? ""}
                          >
                            {row[column.key] ?? "—"}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {rows.length === 0 ? (
                  <p className="px-5 py-8 text-center text-[12px] text-muted">
                    Tidak ada data untuk laporan ini.
                  </p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileBarChart2 className="size-4 text-teal" /> Catatan ekspor
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-[11.5px] leading-relaxed text-muted">
              <p>
                PDF dibuat di server (pdf-lib) dengan header, tanggal, dan nomor halaman; CSV
                memakai pemisah titik koma agar rapi di Excel Indonesia.
              </p>
              <p>
                Setiap ekspor dicatat di audit log. Laporan audit log hanya tersedia untuk Admin
                Kearsipan.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
