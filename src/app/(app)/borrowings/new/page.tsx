import Link from "next/link";
import { ArrowLeft, Handshake, Info, Send } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { can, maskPhysicalCode } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { submitBorrowAction } from "@/lib/actions/borrowings";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const metadata = { title: "Ajukan Peminjaman" };
export const dynamic = "force-dynamic";

function inputDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default async function NewBorrowPage({
  searchParams,
}: {
  searchParams: Promise<{ physicalId?: string; error?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;

  const archives = await prisma.physicalArchive.findMany({
    where: {
      deletedAt: null,
      availability: "STORED",
      document: documentScopeFor(user),
      borrows: {
        none: { status: { in: ["SUBMITTED", "APPROVED", "HANDED_OVER", "OVERDUE"] } },
      },
    },
    orderBy: { physicalCode: "asc" },
    include: {
      document: { select: { docNumber: true, title: true, confidentiality: true, status: true } },
      box: {
        include: {
          shelf: { include: { cabinet: { include: { room: true } } } },
        },
      },
    },
  });

  const selectedId = query.physicalId ?? "";
  const selected = archives.find((archive) => archive.id === selectedId) ?? null;

  const today = new Date();
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 7);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3">
        <Link
          href="/borrowings"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke daftar peminjaman
        </Link>
      </div>

      <PageHeader
        title="Ajukan Peminjaman"
        description="Permintaan dokumen asli dari boks. Admin Kearsipan akan memeriksa dan mencatat serah terima."
      />

      {query.error ? (
        <Alert tone="danger" title="Pengajuan gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      {!user.divisionId ? (
        <Alert tone="warning" title="Akun belum memiliki divisi" className="mb-4">
          Peminjaman memerlukan divisi pemohon. Hubungi Admin Kearsipan untuk melengkapi data akun
          Anda.
        </Alert>
      ) : null}

      {archives.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Handshake className="size-7 text-muted" />
            <p className="text-[14px] font-semibold text-navy-900">
              Tidak ada arsip fisik yang dapat dipinjam
            </p>
            <p className="max-w-md text-[12px] text-muted">
              Semua arsip sedang dipinjam, belum ditempatkan, atau berada di luar kewenangan Anda.
            </p>
            <Link href="/physical" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Lihat arsip fisik
            </Link>
          </CardContent>
        </Card>
      ) : (
        <form action={submitBorrowAction}>
          <Card>
            <CardHeader>
              <CardTitle>Detail pengajuan</CardTitle>
              <CardDescription>
                Durasi maksimal 31 hari. Alasan dipakai Admin untuk menilai pengajuan.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="physicalArchiveId">Dokumen asli *</Label>
                <Select
                  id="physicalArchiveId"
                  name="physicalArchiveId"
                  required
                  defaultValue={selectedId}
                >
                  <option value="" disabled>
                    Pilih arsip fisik…
                  </option>
                  {archives.map((archive) => (
                    <option key={archive.id} value={archive.id}>
                      {can(user.role, "physical.manage")
                        ? archive.physicalCode
                        : maskPhysicalCode(archive.physicalCode)}{" "}
                      — {archive.document.docNumber} ({archive.document.title})
                    </option>
                  ))}
                </Select>
                {selected ? (
                  <p className="rounded-lg border border-line bg-canvas/60 p-2 text-[11px] leading-relaxed text-muted">
                    Kerahasiaan {selected.document.confidentiality} · Lokasi boks diberikan
                    setelah pengajuan disetujui.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="requestedFrom">Mulai dipinjam *</Label>
                <Input
                  id="requestedFrom"
                  name="requestedFrom"
                  type="date"
                  required
                  defaultValue={inputDate(today)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="requestedUntil">Sampai dengan *</Label>
                <Input
                  id="requestedUntil"
                  name="requestedUntil"
                  type="date"
                  required
                  defaultValue={inputDate(nextWeek)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="purpose">Alasan peminjaman *</Label>
                <Textarea
                  id="purpose"
                  name="purpose"
                  required
                  minLength={10}
                  maxLength={1000}
                  placeholder="mis. Pemeriksaan klausul perpanjangan kontrak oleh Divisi Hukum…"
                />
              </div>

              <div className="sm:col-span-2">
                <Alert tone="info" title="Alur setelah diajukan">
                  <span className="flex items-start gap-1.5">
                    <Info className="mt-0.5 size-3.5 shrink-0" />
                    Pengajuan → persetujuan Admin → serah terima dokumen → pengembalian dengan
                    verifikasi kondisi. Setiap langkah tercatat di audit log.
                  </span>
                </Alert>
              </div>
            </CardContent>
          </Card>

          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link href="/borrowings" className={buttonVariants({ variant: "outline" })}>
              Batal
            </Link>
            <Button type="submit" disabled={!user.divisionId}>
              <Send /> Kirim pengajuan
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
