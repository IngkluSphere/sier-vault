import Link from "next/link";
import {
  Archive,
  BadgeCheck,
  CheckCircle2,
  ClipboardCheck,
  FileClock,
  XCircle,
} from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { decideApprovalAction } from "@/lib/actions/approvals";
import { CONFIDENTIALITY_LABELS } from "@/lib/auth/roles";
import {
  DOCUMENT_STATUS_LABELS,
} from "@/lib/utils/labels";
import { formatDateTime, formatFileSize, formatNumber } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const metadata = { title: "Persetujuan Dokumen" };
export const dynamic = "force-dynamic";

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ decided?: string; error?: string }>;
}) {
  await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);
  const query = await searchParams;

  const [pending, recent, pendingCount, approvedCount, archivedCount, rejectedCount] =
    await Promise.all([
      prisma.approvalWorkflow.findMany({
        where: { status: "PENDING_VERIFICATION" },
        orderBy: { submittedAt: "asc" },
        include: {
          document: {
            select: {
              id: true,
              docNumber: true,
              title: true,
              confidentiality: true,
              division: { select: { name: true } },
              uploader: { select: { name: true } },
            },
          },
          version: { select: { versionNo: true, fileName: true, sizeBytes: true } },
          submittedBy: { select: { name: true } },
        },
      }),
      prisma.approvalWorkflow.findMany({
        where: { status: { in: ["APPROVED", "REJECTED", "ARCHIVED"] } },
        orderBy: { decidedAt: "desc" },
        take: 10,
        include: {
          document: { select: { id: true, docNumber: true, title: true } },
          version: { select: { versionNo: true } },
          decidedBy: { select: { name: true } },
        },
      }),
      prisma.approvalWorkflow.count({ where: { status: "PENDING_VERIFICATION" } }),
      prisma.approvalWorkflow.count({ where: { status: "APPROVED" } }),
      prisma.document.count({ where: { status: "ARCHIVED", deletedAt: null } }),
      prisma.approvalWorkflow.count({ where: { status: "REJECTED" } }),
    ]);

  return (
    <div>
      <PageHeader
        title="Persetujuan Dokumen"
        description="Antrian verifikasi dokumen digital: setujui, tolak dengan catatan, lalu tetapkan sebagai arsip resmi. Keputusan tercatat di audit log."
      />

      {query.decided === "approved" ? (
        <Alert tone="success" title="Dokumen disetujui" className="mb-4">
          Status dokumen menjadi Disetujui. Tetapkan sebagai arsip resmi dari detail dokumen.
        </Alert>
      ) : null}
      {query.decided === "rejected" ? (
        <Alert tone="warning" title="Dokumen ditolak" className="mb-4">
          Pemohon menerima notifikasi beserta catatan Anda.
        </Alert>
      ) : null}
      {query.error ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Menunggu verifikasi", value: pendingCount, icon: FileClock, tone: "bg-amber-50 text-amber-700" },
          { label: "Disetujui", value: approvedCount, icon: BadgeCheck, tone: "bg-emerald-50 text-emerald-700" },
          { label: "Arsip resmi", value: archivedCount, icon: Archive, tone: "bg-navy-50 text-navy-800" },
          { label: "Ditolak", value: rejectedCount, icon: XCircle, tone: "bg-red-50 text-red-700" },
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

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ClipboardCheck className="size-4 text-accent-blue" /> Antrian verifikasi
              </CardTitle>
              <CardDescription>
                {pendingCount === 0
                  ? "Tidak ada dokumen menunggu keputusan."
                  : `${pendingCount} dokumen menunggu keputusan Admin Kearsipan.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pending.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="Antrian kosong"
                  description="Semua pengajuan verifikasi sudah diputuskan."
                />
              ) : null}

              {pending.map((workflow) => (
                <div key={workflow.id} className="rounded-xl border border-line p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        href={`/documents/${workflow.document.id}`}
                        className="text-[13px] font-semibold text-navy-900 hover:text-accent-blue"
                      >
                        {workflow.document.docNumber}
                      </Link>
                      <p className="mt-0.5 max-w-[420px] truncate text-[12px] text-muted">
                        {workflow.document.title}
                      </p>
                      <p className="mt-1 text-[10.5px] text-slate-400">
                        v{workflow.version.versionNo} · {workflow.version.fileName} ·{" "}
                        {formatFileSize(workflow.version.sizeBytes)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">
                        {CONFIDENTIALITY_LABELS[workflow.document.confidentiality]}
                      </Badge>
                      <Badge variant="warning">
                        {DOCUMENT_STATUS_LABELS.PENDING_VERIFICATION}
                      </Badge>
                    </div>
                  </div>

                  <p className="mt-2 text-[11px] text-muted">
                    Diajukan {formatDateTime(workflow.submittedAt)} oleh{" "}
                    {workflow.submittedBy.name} · Divisi {workflow.document.division.name}
                  </p>

                  <details className="group mt-2.5">
                    <summary className="cursor-pointer text-[11.5px] font-medium text-navy-800">
                      Beri keputusan
                    </summary>
                    <form action={decideApprovalAction} className="mt-2 space-y-2">
                      <input type="hidden" name="id" value={workflow.id} />
                      <div className="space-y-1">
                        <label
                          htmlFor={`decision-${workflow.id}`}
                          className="text-[10.5px] font-medium text-muted"
                        >
                          Keputusan
                        </label>
                        <Select
                          id={`decision-${workflow.id}`}
                          name="decision"
                          defaultValue="APPROVE"
                          className="h-9 text-[12px]"
                        >
                          <option value="APPROVE">Setujui</option>
                          <option value="REJECT">Tolak</option>
                        </Select>
                      </div>
                      <Textarea
                        name="note"
                        maxLength={1000}
                        placeholder="Catatan pemeriksaan (opsional untuk setuju, disarankan untuk menolak)…"
                        className="min-h-[64px]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" size="sm">
                          <CheckCircle2 /> Simpan keputusan
                        </Button>
                      </div>
                    </form>
                  </details>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Keputusan terakhir</CardTitle>
              <CardDescription>10 pengajuan terakhir yang sudah diputuskan.</CardDescription>
            </CardHeader>
            <CardContent>
              {recent.length === 0 ? (
                <p className="text-[12px] text-muted">Belum ada keputusan.</p>
              ) : (
                <ul className="space-y-2.5">
                  {recent.map((workflow) => (
                    <li key={workflow.id} className="border-b border-line pb-2 last:border-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/documents/${workflow.document.id}`}
                          className="text-[11.5px] font-medium text-navy-900 hover:text-accent-blue"
                        >
                          {workflow.document.docNumber}
                        </Link>
                        <Badge
                          variant={
                            workflow.status === "APPROVED"
                              ? "success"
                              : workflow.status === "ARCHIVED"
                                ? "navy"
                                : "danger"
                          }
                        >
                          {workflow.status === "ARCHIVED" ? "Arsip resmi" : workflow.status === "APPROVED" ? "Disetujui" : "Ditolak"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-[10.5px] text-muted">
                        v{workflow.version.versionNo} ·{" "}
                        {workflow.decidedBy?.name ?? "Admin"} ·{" "}
                        {workflow.decidedAt ? formatDateTime(workflow.decidedAt) : "—"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Alur status dokumen</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-[11.5px] leading-relaxed text-muted">
              <p className="font-medium text-navy-900">Draft → Menunggu verifikasi → Disetujui → Arsip resmi</p>
              <p>
                Pengunggah/pemilik draf mengajukan verifikasi dari detail dokumen. Admin memutuskan
                di halaman ini, lalu menetapkan arsip resmi dari detail dokumen.
              </p>
              <p className="text-[10.5px] text-slate-400">
                Penolakan mengembalikan dokumen ke status Ditolak dan dapat diajukan ulang setelah
                diperbaiki.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
