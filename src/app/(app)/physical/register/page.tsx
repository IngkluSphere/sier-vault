import Link from "next/link";
import { ArrowLeft, Archive, Save } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { registerPhysicalAction } from "@/lib/actions/physical";
import { CONDITION_LABELS } from "@/lib/utils/labels";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const metadata = { title: "Daftarkan Arsip Fisik" };
export const dynamic = "force-dynamic";

export default async function RegisterPhysicalPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);
  const query = await searchParams;

  const [documents, boxes, custodians] = await Promise.all([
    prisma.document.findMany({
      where: {
        deletedAt: null,
        OR: [{ physical: null }, { physical: { deletedAt: { not: null } } }],
      },
      orderBy: { docNumber: "asc" },
      select: { id: true, docNumber: true, title: true },
    }),
    prisma.archiveBox.findMany({
      where: { deletedAt: null },
      orderBy: { code: "asc" },
      include: {
        shelf: {
          include: {
            cabinet: { include: { room: { include: { building: true } } } },
          },
        },
        _count: { select: { archives: true } },
      },
    }),
    prisma.user.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, division: { select: { name: true } } },
    }),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3">
        <Link
          href="/physical"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke arsip fisik
        </Link>
      </div>

      <PageHeader
        title="Daftarkan Arsip Fisik"
        description="Hubungkan dokumen asli ke boks penyimpanan. Satu dokumen hanya memiliki satu catatan arsip fisik aktif."
      />

      {query.error ? (
        <Alert tone="danger" title="Arsip gagal didaftarkan" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      {documents.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Archive className="size-7 text-muted" />
            <p className="text-[14px] font-semibold text-navy-900">
              Semua dokumen sudah memiliki arsip fisik
            </p>
            <p className="max-w-md text-[12px] text-muted">
              Setiap dokumen aktif sudah terhubung ke satu catatan arsip fisik.
            </p>
            <Link href="/physical" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Kembali
            </Link>
          </CardContent>
        </Card>
      ) : (
        <form action={registerPhysicalAction}>
          <Card>
            <CardHeader>
              <CardTitle>Detail arsip</CardTitle>
              <CardDescription>
                Kode arsip fisik dibuat otomatis (ARS- tahun - urutan) dan QR Code dibuat setelah
                tersimpan.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="documentId">Dokumen *</Label>
                <Select id="documentId" name="documentId" required defaultValue="">
                  <option value="" disabled>
                    Pilih dokumen…
                  </option>
                  {documents.map((document) => (
                    <option key={document.id} value={document.id}>
                      {document.docNumber} — {document.title}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="boxId">Boks penyimpanan</Label>
                <Select id="boxId" name="boxId" defaultValue="">
                  <option value="">Belum ditempatkan</option>
                  {boxes.map((box) => (
                    <option
                      key={box.id}
                      value={box.id}
                      disabled={box._count.archives >= box.capacity}
                    >
                      {box.shelf.cabinet.room.building.name} › {box.shelf.cabinet.room.name} ›{" "}
                      {box.shelf.cabinet.name} › {box.shelf.name} › {box.name} (
                      {box._count.archives}/{box.capacity})
                    </option>
                  ))}
                </Select>
                <p className="text-[10.5px] text-muted">
                  Boks penuh otomatis tidak dapat dipilih, dan server tetap memeriksa kapasitas.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="condition">Kondisi fisik *</Label>
                <Select id="condition" name="condition" defaultValue="BAIK">
                  {Object.entries(CONDITION_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="custodianUserId">Penanggung jawab</Label>
                <Select id="custodianUserId" name="custodianUserId" defaultValue="">
                  <option value="">Tanpa penanggung jawab</option>
                  {custodians.map((custodian) => (
                    <option key={custodian.id} value={custodian.id}>
                      {custodian.name}
                      {custodian.division ? ` — ${custodian.division.name}` : ""}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="notes">Catatan</Label>
                <Textarea
                  id="notes"
                  name="notes"
                  maxLength={2000}
                  placeholder="Kondisi khusus, jumlah lembar, atau hal yang perlu diperiksa…"
                />
              </div>

              <div className="hidden sm:block" />
            </CardContent>
          </Card>

          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link href="/physical" className={buttonVariants({ variant: "outline" })}>
              Batal
            </Link>
            <Button type="submit">
              <Save /> Simpan arsip fisik
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
