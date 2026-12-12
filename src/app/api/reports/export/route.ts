import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/roles";
import {
  REPORTS,
  buildReportCsv,
  buildReportPdf,
  isReportKey,
  loadReport,
} from "@/lib/reports";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sesi tidak valid." }, { status: 401 });
  }
  if (!can(user.role, "report.view")) {
    return NextResponse.json({ error: "Tidak berwenang." }, { status: 403 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? "";
  const format = url.searchParams.get("format") === "csv" ? "csv" : "pdf";

  if (!isReportKey(type)) {
    return NextResponse.json({ error: "Jenis laporan tidak dikenal." }, { status: 400 });
  }

  const definition = REPORTS[type];
  if (definition.adminOnly && !can(user.role, "audit.view")) {
    return NextResponse.json({ error: "Laporan ini khusus Admin Kearsipan." }, { status: 403 });
  }

  const rows = await loadReport(type, { role: user.role });
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `sier-vault-${type}-${stamp}.${format === "csv" ? "csv" : "pdf"}`;

  await writeAuditLog({
    actorId: user.id,
    actorLabel: user.email,
    action: "REPORT_EXPORTED",
    entityType: "REPORT",
    entityId: type,
    description: `Mengekspor laporan ${definition.title} (${format.toUpperCase()}, ${rows.length} baris)`,
    metadata: { type, format, rows: rows.length },
    ...(await getRequestContext()),
  });

  if (format === "csv") {
    const csv = buildReportCsv(definition, rows);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const pdfBytes = await buildReportPdf(definition, rows);
  return new NextResponse(new Uint8Array(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
