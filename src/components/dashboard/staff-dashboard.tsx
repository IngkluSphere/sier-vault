import Link from "next/link";
import { Bell, FileText, FolderOpen, Handshake, Upload } from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { formatDate, formatRelative } from "@/lib/utils/format";
import { BORROW_STATUS_LABELS } from "@/lib/utils/labels";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export async function StaffDashboard({ user }: { user: CurrentUser }) {
  const scope = documentScopeFor(user);

  const [accessibleCount, myUploads, activeRequests, unreadCount, recentDocuments, myRequests, notifications] =
    await Promise.all([
      prisma.document.count({ where: scope }),
      prisma.document.count({ where: { AND: [scope, { uploaderId: user.id }] } }),
      prisma.borrowRequest.count({
        where: {
          requesterId: user.id,
          status: { in: ["SUBMITTED", "APPROVED", "HANDED_OVER", "OVERDUE"] },
        },
      }),
      prisma.notification.count({ where: { userId: user.id, isRead: false } }),
      prisma.document.findMany({
        where: scope,
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { category: true },
      }),
      prisma.borrowRequest.findMany({
        where: { requesterId: user.id },
        orderBy: { createdAt: "desc" },
        take: 4,
        include: { document: { select: { title: true, docNumber: true } } },
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

  return (
    <div>
      <PageHeader
        title={`Halo, ${user.name.split(" ")[0]}`}
        description={`${user.roleName}${user.divisionName ? ` · ${user.divisionName}` : ""}. Dokumen Rahasia tidak dapat diakses role Anda.`}
        actions={
          <Link href="/documents" className={buttonVariants({ size: "sm" })}>
            <FolderOpen /> Cari dokumen
          </Link>
        }
      />

      <section className="animate-fade-up grid grid-cols-2 gap-3 xl:grid-cols-4" style={{ animationDelay: "60ms" }}>
        <StatCard
          label="Dokumen dapat diakses"
          value={accessibleCount}
          hint="Sesuai tingkat kerahasiaan role Anda"
          icon={FileText}
          tone="navy"
          href="/documents"
        />
        <StatCard
          label="Dokumen yang Anda unggah"
          value={myUploads}
          hint="Termasuk draft dan revisi"
          icon={Upload}
          tone="blue"
          href="/documents"
        />
        <StatCard
          label="Pengajuan peminjaman aktif"
          value={activeRequests}
          hint="Diajukan / disetujui / dipinjam"
          icon={Handshake}
          tone="teal"
          href="/borrowings"
        />
        <StatCard
          label="Notifikasi belum dibaca"
          value={unreadCount}
          hint="Pengingat & perubahan status"
          icon={Bell}
          tone="amber"
          href="/notifications"
        />
      </section>

      <section className="animate-fade-up mt-4 grid gap-4 lg:grid-cols-3" style={{ animationDelay: "140ms" }}>
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-start justify-between">
            <div>
              <CardTitle>Dokumen terbaru yang dapat Anda akses</CardTitle>
              
            </div>
            <Badge variant="outline">read-only</Badge>
          </CardHeader>
          <CardContent className="space-y-1">
            {recentDocuments.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-muted">
                Belum ada dokumen yang dapat diakses.
              </p>
            ) : (
              recentDocuments.map((document) => (
                <div
                  key={document.id}
                  className="flex items-start justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-canvas"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-navy-900">
                      {document.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {document.docNumber} · {document.category.name} ·{" "}
                      {formatDate(document.createdAt)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      document.confidentiality === "PUBLIK"
                        ? "success"
                        : document.confidentiality === "INTERNAL"
                          ? "info"
                          : document.confidentiality === "TERBATAS"
                            ? "warning"
                            : "danger"
                    }
                  >
                    {document.confidentiality}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notifikasi terbaru</CardTitle>
            <CardDescription>Pengingat yang terkait dengan Anda.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {notifications.length === 0 ? (
              <p className="py-4 text-center text-[13px] text-muted">Tidak ada notifikasi.</p>
            ) : (
              notifications.map((notification) => (
                <div
                  key={notification.id}
                  className="rounded-lg border border-line p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[12px] font-medium leading-snug text-navy-900">
                      {notification.title}
                    </p>
                    {!notification.isRead ? (
                      <span className="mt-1 size-1.5 shrink-0 rounded-full bg-accent-blue" />
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">
                    {notification.message}
                  </p>
                  <p className="mt-1 text-[10.5px] text-slate-400">
                    {formatRelative(notification.createdAt)}
                  </p>
                </div>
              ))
            )}
            <Link
              href="/notifications"
              className="block pt-1 text-center text-[11.5px] font-medium text-accent-blue hover:underline"
            >
              Lihat semua notifikasi
            </Link>
          </CardContent>
        </Card>
      </section>

      <section className="mt-4">
        <Card>
          <CardHeader>
            <CardTitle>Status pengajuan peminjaman Anda</CardTitle>
            <CardDescription>
              Dokumen fisik asli hanya keluar setelah disetujui Admin Kearsipan.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {myRequests.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-muted">
                Belum ada pengajuan. Buka halaman peminjaman untuk mengajukan.
              </p>
            ) : (
              myRequests.map((request) => (
                <div
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-2.5 hover:bg-canvas"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-navy-900">
                      {request.document.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {request.requestNo} · diajukan {formatDate(request.createdAt)}
                    </p>
                  </div>
                  <Badge
                    variant={
                      request.status === "APPROVED"
                        ? "success"
                        : request.status === "REJECTED"
                          ? "danger"
                          : request.status === "OVERDUE"
                            ? "danger"
                            : request.status === "HANDED_OVER"
                              ? "warning"
                              : request.status === "RETURNED"
                                ? "outline"
                                : "info"
                    }
                  >
                    {BORROW_STATUS_LABELS[request.status] ?? request.status}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
