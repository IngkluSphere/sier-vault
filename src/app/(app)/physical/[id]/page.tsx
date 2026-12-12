import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRightLeft,
  Archive,
  CalendarClock,
  ExternalLink,
  FileText,
  History,
  Handshake,
  Lock,
  MapPin,
  Printer,
  QrCode,
  ShieldAlert,
  UserRound,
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
import { PHYSICAL_AVAILABILITIES } from "@/lib/validations/physical";
import { updatePhysicalAction, movePhysicalAction } from "@/lib/actions/physical";
import { qrDataUrl } from "@/lib/qr";
import { getAppBaseUrl } from "@/lib/utils/request";
import {
  AVAILABILITY_LABELS,
  BORROW_STATUS_LABELS,
  CONDITION_LABELS,
} from "@/lib/utils/labels";
import { formatDate, formatDateTime, formatRelative } from "@/lib/utils/format";
import { DeletePhysicalButton } from "@/components/physical/delete-physical-button";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

export const dynamic = "force-dynamic";

const MOVEMENT_LABELS: Record<string, string> = {
  RELOCATION: "Pemindahan lokasi",
  BORROW: "Keluar untuk dipinjam",
  RETURN: "Kembali dari peminjaman",
  INSPECTION: "Pemeriksaan",
  OTHER: "Lainnya",
};

function availabilityTone(status: string) {
  if (status === "STORED") return "success" as const;
  if (status === "BORROWED") return "warning" as const;
  if (status === "MISSING" || status === "DAMAGED") return "danger" as const;
  return "outline" as const;
}

export default async function PhysicalDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; updated?: string; moved?: string; error?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;

  const archive = await prisma.physicalArchive.findFirst({
    where: { AND: [{ id }, { deletedAt: null }, { document: documentScopeFor(user) }] },
    include: {
      document: {
        include: {
          category: { select: { name: true } },
          division: { select: { name: true } },
          uploader: { select: { name: true } },
          picUser: { select: { name: true } },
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
      custodian: { select: { id: true, name: true } },
      movements: {
        orderBy: { movedAt: "desc" },
        take: 10,
        include: { movedBy: { select: { name: true } } },
      },
      borrows: {
        orderBy: { createdAt: "desc" },
        take: 5,
        include: {
          requester: { select: { name: true } },
          record: { select: { dueAt: true, returnedAt: true } },
        },
      },
    },
  });

  if (!archive) notFound();

  const canManage = can(user.role, "physical.manage");
  const hasApprovedBorrow = archive.borrows.some(
    (borrow) =>
      borrow.requesterId === user.id &&
      (LOCATION_GRANTING_BORROW_STATUSES as readonly string[]).includes(borrow.status),
  );
  const showBoxLocation = canViewBoxLocation(user.role, hasApprovedBorrow);
  const activeBorrow = archive.borrows.find((borrow) =>
    ["SUBMITTED", "APPROVED", "HANDED_OVER", "OVERDUE"].includes(borrow.status),
  );

  // Selama pengajuan aktif, halaman ini hanya untuk pemohon dan Admin/Manager.
  if (activeBorrow && !canManage && activeBorrow.requesterId !== user.id) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="mb-3">
          <Link
            href="/physical"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
          >
            <ArrowLeft className="size-3.5" /> Kembali ke arsip fisik
          </Link>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-xl bg-amber-50 text-amber-700">
              <Lock className="size-6" />
            </span>
            <p className="text-[15px] font-semibold text-navy-900">
              Arsip sedang diproses peminjaman
            </p>
            <p className="max-w-md text-[12.5px] leading-relaxed text-muted">
              Arsip ini sedang menunggu atau dalam proses peminjaman oleh pengguna lain. Hanya
              pemohon, Admin Kearsipan, dan Manager yang dapat membuka detailnya sampai proses
              selesai.
            </p>
            <Link
              href="/physical"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Lihat arsip lain
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [boxes, custodians, qr] = await Promise.all([
    prisma.archiveBox.findMany({
      where: { deletedAt: null },
      orderBy: { code: "asc" },
      include: {
        shelf: { include: { cabinet: { include: { room: { include: { building: true } } } } } },
      },
    }),
    canManage
      ? prisma.user.findMany({
          where: { deletedAt: null, isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true, division: { select: { name: true } } },
        })
      : Promise.resolve([]),
    prisma.qrCode.findFirst({
      where: { entityType: "PHYSICAL_ARCHIVE", entityId: archive.id },
      select: { code: true },
    }),
  ]);

  const boxNames = new Map(boxes.map((box) => [box.id, box.name]));
  const baseUrl = await getAppBaseUrl();
  const qrImage = qr ? await qrDataUrl(`${baseUrl}/scan/${qr.code}`) : null;

  const locationParts = archive.box
    ? [
        archive.box.shelf.cabinet.room.building.name,
        archive.box.shelf.cabinet.room.name,
        archive.box.shelf.cabinet.name,
        archive.box.shelf.name,
        archive.box.name,
      ]
    : [];

  return (
    <div>
      <div className="mb-3">
        <Link
          href="/physical"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke arsip fisik
        </Link>
      </div>

      <PageHeader
        title={
          showBoxLocation ? archive.physicalCode : maskPhysicalCode(archive.physicalCode)
        }
        description={`${archive.document.docNumber} · ${archive.document.title}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/documents/${archive.documentId}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <ExternalLink /> Dokumen digital
            </Link>
            {qr && canManage ? (
              <Link
                href={`/label/${archive.id}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Printer /> Label QR
              </Link>
            ) : null}
            {canManage ? <DeletePhysicalButton archiveId={archive.id} code={archive.physicalCode} /> : null}
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={availabilityTone(archive.availability)}>
          {AVAILABILITY_LABELS[archive.availability] ?? archive.availability}
        </Badge>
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
        <Badge variant="outline">{archive.document.category.name}</Badge>
        <Badge variant="outline">{archive.document.division.name}</Badge>
        {activeBorrow ? (
          <Badge variant="warning">
            <Handshake className="size-3" /> {BORROW_STATUS_LABELS[activeBorrow.status] ?? activeBorrow.status}
          </Badge>
        ) : null}
      </div>

      {query.created === "1" ? (
        <Alert tone="success" title="Arsip fisik terdaftar" className="mb-4">
          QR Code dibuat otomatis. Cetak label dari tombol di atas dan tempelkan pada boks/dokumen.
        </Alert>
      ) : null}
      {query.updated === "1" ? (
        <Alert tone="success" title="Arsip diperbarui" className="mb-4">
          Perubahan kondisi/status tercatat di audit log.
        </Alert>
      ) : null}
      {query.moved === "1" ? (
        <Alert tone="success" title="Arsip dipindahkan" className="mb-4">
          Riwayat perpindahan boks tersimpan.
        </Alert>
      ) : null}
      {query.error ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="size-4 text-accent-blue" /> Lokasi & identitas
              </CardTitle>
              <CardDescription>Lokasi berjenjang sampai boks penyimpanan.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-x-6 gap-y-4 text-[12.5px] sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Lokasi boks</p>
                <p className="mt-1 font-medium text-navy-900">
                  {locationParts.length === 0
                    ? "Belum ditempatkan"
                    : showBoxLocation
                      ? locationParts.join(" › ")
                      : "Menunggu persetujuan Admin Kearsipan"}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Kode arsip fisik</p>
                <p className="mt-1 font-mono text-[11.5px] text-navy-900">
                  {showBoxLocation
                    ? archive.physicalCode
                    : maskPhysicalCode(archive.physicalCode)}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Dokumen</p>
                <p className="mt-1 text-navy-900">{archive.document.docNumber}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Nama dokumen</p>
                <p className="mt-1 text-navy-900">{archive.document.title}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Penanggung jawab</p>
                <p className="mt-1 text-navy-900">{archive.custodian?.name ?? "—"}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Pemeriksaan terakhir</p>
                <p className="mt-1 text-navy-900">{formatDate(archive.lastCheckedAt)}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">PIC dokumen</p>
                <p className="mt-1 text-navy-900">{archive.document.picUser?.name ?? "—"}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Dicatat oleh</p>
                <p className="mt-1 text-navy-900">{archive.document.uploader.name}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[10.5px] uppercase tracking-wide text-muted">Catatan</p>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed text-navy-800">
                  {archive.notes?.trim() ? archive.notes : "—"}
                </p>
              </div>
              <p className="border-t border-line pt-2 text-[10.5px] leading-relaxed text-slate-400 sm:col-span-2">
                Dokumen digital adalah salinan kerja; arsip fisik asli tetap bukti hukum utama.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4 text-accent-blue" /> Riwayat perpindahan
              </CardTitle>
              <CardDescription>10 perpindahan terakhir boks arsip ini.</CardDescription>
            </CardHeader>
            <CardContent className="px-0 pb-0">
              {archive.movements.length === 0 ? (
                <p className="px-5 pb-5 text-[12px] text-muted">Belum ada perpindahan tercatat.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-5">Waktu</TableHead>
                      <TableHead>Alasan</TableHead>
                      <TableHead className="hidden sm:table-cell">Boks</TableHead>
                      <TableHead className="hidden md:table-cell">Oleh</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {archive.movements.map((movement) => (
                      <TableRow key={movement.id}>
                        <TableCell className="pl-5 text-[11.5px] text-muted">
                          {formatDateTime(movement.movedAt)}
                        </TableCell>
                        <TableCell className="text-[12px] text-navy-900">
                          {MOVEMENT_LABELS[movement.reason] ?? movement.reason}
                          {movement.notes ? (
                            <span className="block text-[10.5px] text-slate-400">
                              {movement.notes}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="hidden text-[11.5px] text-muted sm:table-cell">
                          {movement.fromBoxId
                            ? (boxNames.get(movement.fromBoxId) ?? "Boks lama")
                            : "Dari luar boks"}{" "}
                          → {movement.toBoxId ? (boxNames.get(movement.toBoxId) ?? "Boks baru") : "Keluar"}
                        </TableCell>
                        <TableCell className="hidden text-[11.5px] text-muted md:table-cell">
                          {movement.movedBy.name}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Handshake className="size-4 text-accent-blue" /> Riwayat peminjaman
              </CardTitle>
              <CardDescription>5 pengajuan terakhir untuk dokumen asli ini.</CardDescription>
            </CardHeader>
            <CardContent>
              {archive.borrows.length === 0 ? (
                <p className="text-[12px] text-muted">Belum pernah dipinjam.</p>
              ) : (
                <ul className="space-y-2.5">
                  {archive.borrows.map((borrow) => (
                    <li
                      key={borrow.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-2.5"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/borrowings/${borrow.id}`}
                          className="text-[12px] font-medium text-navy-900 hover:text-accent-blue"
                        >
                          {borrow.requestNo}
                        </Link>
                        <p className="text-[10.5px] text-muted">
                          {borrow.requester.name} · diajukan {formatDate(borrow.createdAt)}
                          {borrow.record
                            ? ` · batas kembali ${formatDate(borrow.record.dueAt)}`
                            : ""}
                        </p>
                      </div>
                      <Badge
                        variant={
                          borrow.status === "RETURNED"
                            ? "success"
                            : borrow.status === "REJECTED" || borrow.status === "CANCELLED"
                              ? "outline"
                              : borrow.status === "OVERDUE"
                                ? "danger"
                                : "warning"
                        }
                      >
                        {BORROW_STATUS_LABELS[borrow.status] ?? borrow.status}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="size-4 text-accent-blue" /> QR Code arsip
              </CardTitle>
              <CardDescription>Scan untuk membuka halaman ini.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-3">
              {qrImage && showBoxLocation ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrImage}
                    alt={`QR Code ${archive.physicalCode}`}
                    className="size-44 rounded-lg border border-line bg-white p-1"
                  />
                  <p className="font-mono text-[11px] text-muted">{qr?.code}</p>
                  <p className="text-center text-[10.5px] leading-relaxed text-slate-400">
                    QR berisi tautan <span className="font-mono">/scan/&lt;kode&gt;</span> sehingga
                    dapat dibuka kamera ponsel di jaringan yang sama.
                  </p>
                </>
              ) : (
                <p className="text-center text-[11.5px] leading-relaxed text-muted">
                  {qrImage
                    ? "QR Code dan lokasi hanya tersedia untuk Admin Kearsipan, Manager, atau peminjam yang pengajuannya disetujui."
                    : "QR Code belum dibuat untuk arsip ini."}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="size-4 text-accent-blue" /> Peminjaman
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[12px]">
              {activeBorrow ? (
                <>
                  <p className="text-muted">
                    Ada pengajuan aktif:{" "}
                    <span className="font-medium text-navy-900">{activeBorrow.requestNo}</span>
                  </p>
                  <Link
                    href={`/borrowings/${activeBorrow.id}`}
                    className={buttonVariants({ variant: "outline", size: "sm" }) + " w-full"}
                  >
                    Lihat pengajuan
                  </Link>
                </>
              ) : archive.availability === "STORED" ? (
                <>
                  <p className="text-muted">
                    Dokumen asli tersedia di boks. Pengajuan hanya dapat dilakukan oleh pengguna
                    dengan akses ke dokumen ini.
                  </p>
                  <Link
                    href={`/borrowings/new?physicalId=${archive.id}`}
                    className={buttonVariants({ size: "sm" }) + " w-full"}
                  >
                    <Handshake /> Ajukan peminjaman
                  </Link>
                </>
              ) : (
                <p className="text-muted">
                  Status arsip{" "}
                  <span className="font-medium text-navy-900">
                    {AVAILABILITY_LABELS[archive.availability] ?? archive.availability}
                  </span>{" "}
                  — peminjaman baru tidak dapat diajukan.
                </p>
              )}
            </CardContent>
          </Card>

          {canManage ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Archive className="size-4 text-accent-blue" /> Kelola arsip
                  </CardTitle>
                  <CardDescription>
                    Kondisi, status keberadaan, boks, dan penanggung jawab.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form action={updatePhysicalAction} className="space-y-3">
                    <input type="hidden" name="id" value={archive.id} />

                    <div className="space-y-1.5">
                      <Label htmlFor="boxId">Boks</Label>
                      <Select id="boxId" name="boxId" defaultValue={archive.boxId ?? ""}>
                        <option value="">Belum ditempatkan</option>
                        {boxes.map((box) => (
                          <option key={box.id} value={box.id}>
                            {box.shelf.cabinet.room.building.name} › {box.shelf.name} › {box.name}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="condition">Kondisi</Label>
                      <Select id="condition" name="condition" defaultValue={archive.condition}>
                        {Object.entries(CONDITION_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="availability">Status keberadaan</Label>
                      <Select
                        id="availability"
                        name="availability"
                        defaultValue={archive.availability}
                      >
                        {PHYSICAL_AVAILABILITIES.map((value) => (
                          <option key={value} value={value}>
                            {AVAILABILITY_LABELS[value] ?? value}
                          </option>
                        ))}
                      </Select>
                      <p className="text-[10.5px] text-muted">
                        Status &quot;Dipinjam&quot; hanya dapat diubah lewat alur peminjaman.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="custodianUserId">Penanggung jawab</Label>
                      <Select
                        id="custodianUserId"
                        name="custodianUserId"
                        defaultValue={archive.custodianUserId ?? ""}
                      >
                        <option value="">Tanpa penanggung jawab</option>
                        {custodians.map((custodian) => (
                          <option key={custodian.id} value={custodian.id}>
                            {custodian.name}
                            {custodian.division ? ` — ${custodian.division.name}` : ""}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="notes">Catatan</Label>
                      <Textarea
                        id="notes"
                        name="notes"
                        defaultValue={archive.notes ?? ""}
                        maxLength={2000}
                      />
                    </div>

                    {archive.availability === "BORROWED" ? (
                      <Alert tone="warning" title="Sedang dipinjam">
                        Perubahan dinonaktifkan sampai dokumen dikembalikan.
                      </Alert>
                    ) : (
                      <Button type="submit" className="w-full">
                        Simpan perubahan
                      </Button>
                    )}
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ArrowRightLeft className="size-4 text-accent-blue" /> Pindahkan boks
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <form action={movePhysicalAction} className="space-y-3">
                    <input type="hidden" name="id" value={archive.id} />
                    <div className="space-y-1.5">
                      <Label htmlFor="toBoxId">Boks tujuan *</Label>
                      <Select id="toBoxId" name="toBoxId" required defaultValue="">
                        <option value="" disabled>
                          Pilih boks…
                        </option>
                        {boxes
                          .filter((box) => box.id !== archive.boxId)
                          .map((box) => (
                            <option key={box.id} value={box.id}>
                              {box.shelf.cabinet.room.building.name} › {box.shelf.name} ›{" "}
                              {box.name}
                            </option>
                          ))}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="reason">Alasan</Label>
                      <Select id="reason" name="reason" defaultValue="RELOCATION">
                        <option value="RELOCATION">Pemindahan lokasi</option>
                        <option value="INSPECTION">Pemeriksaan</option>
                        <option value="OTHER">Lainnya</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="move-notes">Catatan</Label>
                      <Input id="move-notes" name="notes" maxLength={500} />
                    </div>
                    <Button type="submit" variant="outline" className="w-full">
                      Pindahkan
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserRound className="size-4 text-accent-blue" /> Kewenangan
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-[11.5px] leading-relaxed text-muted">
              <p>
                Role Anda: <span className="font-medium text-navy-900">{user.roleName}</span>
                {user.divisionName ? ` · ${user.divisionName}` : ""}
              </p>
              <p>
                {canManage
                  ? "Anda dapat mengelola seluruh arsip fisik dan lokasi."
                  : "Anda dapat melihat arsip ini dan mengajukan peminjaman sesuai kewenangan dokumen."}
              </p>
              <p className="flex items-start gap-1.5 text-[10.5px] text-slate-400">
                <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
                Metadata arsip fisik mengikuti kewenangan dokumen digitalnya.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="size-4 text-accent-blue" /> Pencatatan
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Terdaftar</span>
                <span className="text-navy-900">{formatDateTime(archive.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Terakhir diubah</span>
                <span className="text-navy-900">{formatRelative(archive.updatedAt)}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
