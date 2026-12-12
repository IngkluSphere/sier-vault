import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Circle,
  FileText,
  Handshake,
  MapPin,
  Send,
  ShieldCheck,
  ThumbsUp,
  TriangleAlert,
  Undo2,
  XCircle,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { can, canViewBoxLocation, maskPhysicalCode } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import {
  cancelBorrowAction,
  decideBorrowAction,
  extendBorrowAction,
  handoverBorrowAction,
  returnBorrowAction,
} from "@/lib/actions/borrowings";
import { BORROW_STATUS_LABELS, CONDITION_LABELS } from "@/lib/utils/labels";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const dynamic = "force-dynamic";

function inputDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function statusTone(status: string) {
  if (status === "RETURNED") return "success" as const;
  if (status === "REJECTED" || status === "CANCELLED") return "outline" as const;
  if (status === "OVERDUE") return "danger" as const;
  if (status === "HANDED_OVER" || status === "APPROVED") return "warning" as const;
  return "info" as const;
}

export default async function BorrowDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    submitted?: string;
    decided?: string;
    handedOver?: string;
    returned?: string;
    cancelled?: string;
    extended?: string;
    error?: string;
  }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const canManage = can(user.role, "borrow.manage");

  const request = await prisma.borrowRequest.findUnique({
    where: { id },
    include: {
      document: {
        select: {
          id: true,
          docNumber: true,
          title: true,
          status: true,
          confidentiality: true,
          category: { select: { name: true } },
          division: { select: { name: true } },
        },
      },
      physicalArchive: {
        include: {
          box: {
            include: {
              shelf: {
                include: {
                  cabinet: { include: { room: { include: { building: true } } } },
                },
              },
            },
          },
        },
      },
      requester: { select: { id: true, name: true, email: true } },
      division: { select: { name: true } },
      reviewedBy: { select: { name: true } },
      record: {
        include: {
          handoverBy: { select: { name: true } },
          receivedBy: { select: { name: true } },
        },
      },
    },
  });

  if (!request) notFound();
  if (!canManage && request.requesterId !== user.id) notFound();

  const now = new Date();
  const due = request.record?.dueAt ?? null;
  const isOverdue = Boolean(due && !request.record?.returnedAt && due.getTime() < now.getTime());
  const isRequester = request.requesterId === user.id;

  const canDecide = canManage && request.status === "SUBMITTED";
  const canHandover = canManage && request.status === "APPROVED" && !request.record;
  const canReturn =
    canManage && Boolean(request.record) && ["HANDED_OVER", "OVERDUE"].includes(request.status);
  const canCancel =
    ["SUBMITTED", "APPROVED"].includes(request.status) && (isRequester || canManage);

  const showBoxLocation = canViewBoxLocation(
    user.role,
    ["APPROVED", "HANDED_OVER", "OVERDUE"].includes(request.status),
  );
  const location = request.physicalArchive.box
    ? [
        request.physicalArchive.box.shelf.cabinet.room.building.name,
        request.physicalArchive.box.shelf.cabinet.room.name,
        request.physicalArchive.box.shelf.cabinet.name,
        request.physicalArchive.box.shelf.name,
        request.physicalArchive.box.name,
      ].join(" › ")
    : "Belum ditempatkan";

  const steps = [
    {
      label: "Diajukan",
      done: true,
      detail: formatDateTime(request.createdAt),
    },
    {
      label:
        request.status === "REJECTED"
          ? "Ditolak"
          : request.status === "CANCELLED"
            ? "Dibatalkan"
            : "Ditinjau Admin",
      done: Boolean(request.reviewedAt),
      detail: request.reviewedAt
        ? `${formatDateTime(request.reviewedAt)}${request.reviewedBy ? ` · ${request.reviewedBy.name}` : ""}`
        : "Menunggu keputusan",
    },
    {
      label: "Serah terima dokumen",
      done: Boolean(request.record),
      detail: request.record
        ? `${formatDateTime(request.record.handoverAt)} · ${request.record.handoverBy.name}`
        : "Belum diserahkan",
    },
    {
      label: "Dikembalikan",
      done: Boolean(request.record?.returnedAt),
      detail: request.record?.returnedAt
        ? `${formatDateTime(request.record.returnedAt)}${request.record.receivedBy ? ` · ${request.record.receivedBy.name}` : ""}`
        : "Belum dikembalikan",
    },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-3">
        <Link
          href="/borrowings"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke daftar peminjaman
        </Link>
      </div>

      <PageHeader
        title={request.requestNo}
        description={`${request.document.docNumber} · ${request.document.title}`}
        actions={
          <Link
            href={`/physical/${request.physicalArchiveId}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <MapPin /> Arsip fisik
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={statusTone(request.status)}>
          {BORROW_STATUS_LABELS[request.status] ?? request.status}
        </Badge>
        {isOverdue ? (
          <Badge variant="danger">
            <TriangleAlert className="size-3" /> Melewati batas kembali
          </Badge>
        ) : null}
        <Badge variant="outline">{request.division.name}</Badge>
        <Badge variant="outline">
          {showBoxLocation
            ? request.physicalArchive.physicalCode
            : maskPhysicalCode(request.physicalArchive.physicalCode)}
        </Badge>
      </div>

      {query.submitted === "1" ? (
        <Alert tone="success" title="Pengajuan terkirim" className="mb-4">
          Admin Kearsipan menerima notifikasi. Anda dapat membatalkan selama belum diserahkan.
        </Alert>
      ) : null}
      {query.decided === "1" ? (
        <Alert tone="success" title="Keputusan tersimpan" className="mb-4">
          Pemohon menerima notifikasi hasil pemeriksaan.
        </Alert>
      ) : null}
      {query.handedOver === "1" ? (
        <Alert tone="success" title="Serah terima tercatat" className="mb-4">
          Status arsip fisik menjadi Dipinjam sampai dikembalikan.
        </Alert>
      ) : null}
      {query.returned === "1" ? (
        <Alert tone="success" title="Pengembalian tercatat" className="mb-4">
          Kondisi dokumen sudah diverifikasi dan status arsip diperbarui.
        </Alert>
      ) : null}
      {query.extended === "1" ? (
        <Alert tone="success" title="Batas pengembalian diperpanjang" className="mb-4">
          Pemohon menerima notifikasi dengan batas baru.
        </Alert>
      ) : null}
      {query.cancelled === "1" ? (
        <Alert tone="success" title="Pengajuan dibatalkan" className="mb-4">
          Tidak ada perubahan pada lokasi fisik.
        </Alert>
      ) : null}
      {query.error ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="size-4 text-accent-blue" /> Informasi pengajuan
              </CardTitle>
              <CardDescription>Data yang diisi pemohon dan keputusan Admin.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-x-6 gap-y-4 text-[12.5px] sm:grid-cols-2">
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Pemohon</p>
                <p className="mt-1 font-medium text-navy-900">{request.requester.name}</p>
                <p className="text-[11px] text-muted">{request.requester.email}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Divisi</p>
                <p className="mt-1 text-navy-900">{request.division.name}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Rencana pinjam</p>
                <p className="mt-1 text-navy-900">
                  {formatDate(request.requestedFrom)} — {formatDate(request.requestedUntil)}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Diajukan</p>
                <p className="mt-1 text-navy-900">{formatDateTime(request.createdAt)}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Alasan</p>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed text-navy-800">
                  {request.purpose}
                </p>
              </div>
              {request.reviewNote ? (
                <div className="sm:col-span-2">
                  <p className="text-[10.5px] uppercase tracking-wide text-muted">
                    Catatan Admin
                  </p>
                  <p className="mt-1 whitespace-pre-wrap leading-relaxed text-navy-800">
                    {request.reviewNote}
                  </p>
                </div>
              ) : null}
              <div className="sm:col-span-2">
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Lokasi dokumen asli</p>
                <p className="mt-1 text-navy-900">
                  {showBoxLocation
                    ? location
                    : "Lokasi boks diberikan setelah pengajuan disetujui Admin Kearsipan."}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="size-4 text-accent-blue" /> Catatan serah terima
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-[12.5px]">
              {request.record ? (
                <>
                  <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <div>
                      <p className="text-[10.5px] uppercase tracking-wide text-muted">Diserahkan</p>
                      <p className="mt-0.5 text-navy-900">
                        {formatDateTime(request.record.handoverAt)} ·{" "}
                        {request.record.handoverBy.name}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10.5px] uppercase tracking-wide text-muted">
                        Batas pengembalian
                      </p>
                      <p className={isOverdue ? "mt-0.5 font-medium text-danger" : "mt-0.5 text-navy-900"}>
                        {formatDate(request.record.dueAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10.5px] uppercase tracking-wide text-muted">
                        Dikembalikan
                      </p>
                      <p className="mt-0.5 text-navy-900">
                        {request.record.returnedAt
                          ? formatDateTime(request.record.returnedAt)
                          : "Belum dikembalikan"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10.5px] uppercase tracking-wide text-muted">
                        Kondisi saat kembali
                      </p>
                      <p className="mt-0.5 text-navy-900">
                        {request.record.returnCondition
                          ? (CONDITION_LABELS[request.record.returnCondition] ??
                            request.record.returnCondition)
                          : "—"}
                      </p>
                    </div>
                  </div>
                  {request.record.conditionNote ? (
                    <p className="rounded-lg bg-canvas/70 p-2.5 text-[11.5px] leading-relaxed text-muted">
                      {request.record.conditionNote}
                    </p>
                  ) : null}
                  {request.record.overdueFlag ? (
                    <Badge variant="danger">Dikembalikan terlambat</Badge>
                  ) : null}
                </>
              ) : (
                <p className="text-muted">
                  Belum ada serah terima. Dokumen asli masih tercatat di lokasi penyimpanan.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {canDecide ? (
            <Card>
              <CardHeader>
                <CardTitle>Putuskan pengajuan</CardTitle>
                <CardDescription>Setujui atau tolak dengan catatan.</CardDescription>
              </CardHeader>
              <CardContent>
                <form action={decideBorrowAction} className="space-y-3">
                  <input type="hidden" name="id" value={request.id} />
                  <div className="space-y-1.5">
                    <Label htmlFor="decision">Keputusan *</Label>
                    <Select id="decision" name="decision" required defaultValue="APPROVE">
                      <option value="APPROVE">Setujui</option>
                      <option value="REJECT">Tolak</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="note">Catatan</Label>
                    <Textarea id="note" name="note" maxLength={1000} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button type="submit" className="col-span-2 w-full">
                      <ThumbsUp /> Simpan keputusan
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {canHandover ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Handshake className="size-4 text-accent-blue" /> Serah terima
                </CardTitle>
                <CardDescription>Catat penyerahan dokumen asli ke pemohon.</CardDescription>
              </CardHeader>
              <CardContent>
                <form action={handoverBorrowAction} className="space-y-3">
                  <input type="hidden" name="id" value={request.id} />
                  <div className="space-y-1.5">
                    <Label htmlFor="dueAt">Batas pengembalian *</Label>
                    <Input
                      id="dueAt"
                      name="dueAt"
                      type="date"
                      required
                      defaultValue={inputDate(request.requestedUntil)}
                    />
                  </div>
                  <Button type="submit" className="w-full">
                    <Handshake /> Serahkan dokumen
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {canManage && request.record && !request.record.returnedAt ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarClock className="size-4 text-accent-blue" /> Perpanjang peminjaman
                </CardTitle>
                <CardDescription>
                  Ubah batas pengembalian. Saat ini {formatDate(request.record.dueAt)}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form action={extendBorrowAction} className="space-y-3">
                  <input type="hidden" name="id" value={request.id} />
                  <div className="space-y-1.5">
                    <Label htmlFor="extendDueAt">Batas pengembalian baru *</Label>
                    <Input
                      id="extendDueAt"
                      name="dueAt"
                      type="date"
                      required
                      defaultValue={inputDate(
                        new Date(request.record.dueAt.getTime() + 7 * 86_400_000),
                      )}
                    />
                  </div>
                  <Button type="submit" variant="outline" className="w-full">
                    Perpanjang
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {canReturn ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Undo2 className="size-4 text-accent-blue" /> Pengembalian
                </CardTitle>
                <CardDescription>Verifikasi kondisi dokumen saat diterima.</CardDescription>
              </CardHeader>
              <CardContent>
                <form action={returnBorrowAction} className="space-y-3">
                  <input type="hidden" name="id" value={request.id} />
                  <div className="space-y-1.5">
                    <Label htmlFor="condition">Kondisi dokumen *</Label>
                    <Select id="condition" name="condition" required defaultValue="BAIK">
                      {Object.entries(CONDITION_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="return-note">Catatan pemeriksaan</Label>
                    <Textarea id="return-note" name="note" maxLength={1000} />
                  </div>
                  <Button type="submit" className="w-full">
                    <CheckCircle2 /> Terima pengembalian
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {canCancel ? (
            <Card>
              <CardHeader>
                <CardTitle>Batalkan pengajuan</CardTitle>
              </CardHeader>
              <CardContent>
                <form action={cancelBorrowAction}>
                  <input type="hidden" name="id" value={request.id} />
                  <Button type="submit" variant="outline" className="w-full">
                    <XCircle /> Batalkan
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Send className="size-4 text-accent-blue" /> Riwayat status
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3">
                {steps.map((step, index) => (
                  <li key={index} className="flex gap-2.5">
                    <span className="mt-0.5">
                      {step.done ? (
                        <CheckCircle2 className="size-4 text-teal" />
                      ) : (
                        <Circle className="size-4 text-slate-300" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p
                        className={
                          step.done
                            ? "text-[12px] font-medium text-navy-900"
                            : "text-[12px] text-muted"
                        }
                      >
                        {step.label}
                      </p>
                      <p className="text-[10.5px] text-slate-400">{step.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
              {request.status === "REJECTED" ? (
                <p className="mt-3 rounded-lg bg-red-50 p-2 text-[11px] text-red-700">
                  Pengajuan ditolak. Pemohon dapat mengajukan ulang.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-teal" /> Kewenangan
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-[11.5px] leading-relaxed text-muted">
              <p>
                Role Anda: <span className="font-medium text-navy-900">{user.roleName}</span>
              </p>
              <p>
                {canManage
                  ? "Admin Kearsipan dan Manager dapat menyetujui, mencatat serah terima, dan menerima pengembalian."
                  : "Anda hanya dapat melihat pengajuan Anda sendiri dan membatalkannya sebelum serah terima."}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
