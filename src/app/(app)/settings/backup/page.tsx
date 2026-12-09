import {
  DatabaseBackup,
  Download,
  FileJson,
  HardDrive,
  Lock,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { createBackupAction } from "@/lib/actions/backup";
import { formatDateTime, formatFileSize, formatNumber } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Backup & Data" };
export const dynamic = "force-dynamic";

export default async function BackupPage({
  searchParams,
}: {
  searchParams: Promise<{
    created?: string;
    error?: string;
    imported?: string;
    ins?: string;
    skip?: string;
  }>;
}) {
  await requireRole(["ADMIN_KEARSIPAN"]);
  const query = await searchParams;

  const [records, total, totalBytes] = await Promise.all([
    prisma.backupRecord.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { createdBy: { select: { name: true } } },
    }),
    prisma.backupRecord.count(),
    prisma.backupRecord.aggregate({ _sum: { sizeBytes: true } }),
  ]);

  const lastBackup = records[0] ?? null;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Backup & Data"
        description="Buat backup terenkripsi metadata database, unduh data sebagai JSON/CSV, dan pantau riwayat backup. Khusus Admin Kearsipan."
      />

      {query.created === "1" ? (
        <Alert tone="success" title="Backup dibuat" className="mb-4">
          File terenkripsi tersimpan di server dan tercatat di audit log. Unduh dari tabel riwayat.
        </Alert>
      ) : null}
      {query.imported === "1" ? (
        <Alert tone="success" title="Impor selesai" className="mb-4">
          {formatNumber(Number(query.ins ?? 0))} baris ditambahkan,{" "}
          {formatNumber(Number(query.skip ?? 0))} baris dilewati karena sudah ada. Data lama tidak
          diubah atau dihapus.
        </Alert>
      ) : null}
      {query.error ? (
        <Alert tone="danger" title="Backup gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          { label: "Total backup", value: formatNumber(total), icon: DatabaseBackup, tone: "bg-navy-50 text-navy-800" },
          {
            label: "Ukuran tersimpan",
            value: formatFileSize(totalBytes._sum.sizeBytes ?? 0),
            icon: HardDrive,
            tone: "bg-sky-50 text-sky-700",
          },
          {
            label: "Backup terakhir",
            value: lastBackup ? formatDateTime(lastBackup.createdAt) : "Belum ada",
            icon: ShieldCheck,
            tone: "bg-teal-50 text-teal-700",
          },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${stat.tone}`}>
                <stat.icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] text-muted">{stat.label}</p>
                <p className="truncate font-display text-[15px] font-semibold text-navy-900 tabular">
                  {stat.value}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="size-4 text-accent-blue" /> Backup terenkripsi
            </CardTitle>
            <CardDescription>
              Metadata seluruh tabel (kecuali hash kata sandi) dienkripsi AES-256-GCM lalu disimpan
              di server.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form action={createBackupAction}>
              <Button type="submit" className="w-full sm:w-auto">
                <DatabaseBackup /> Buat backup sekarang
              </Button>
            </form>
            <p className="text-[11px] leading-relaxed text-muted">
              Kunci enkripsi diturunkan dari <code>BACKUP_KEY</code> (fallback{" "}
              <code>AUTH_SECRET</code>) di server. File <code>.json.enc</code> hanya bisa dibuka
              dengan kunci yang sama.
            </p>
            <Alert tone="warning" title="Batas backup ini">
              Backup berisi metadata database, bukan file PDF/gambar dokumen. File dokumen berada di{" "}
              <code>storage/documents</code> dan perlu disalin terpisah.
            </Alert>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileJson className="size-4 text-accent-blue" /> Unduh data
            </CardTitle>
            <CardDescription>
              Ekspor data domain sebagai JSON yang dapat dibaca untuk keperluan analisis atau
              migrasi.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <a
              href="/api/backups/export"
              className={buttonVariants({ variant: "outline" }) + " w-full sm:w-auto"}
            >
              <Download /> Unduh data JSON
            </a>
            <p className="text-[11px] leading-relaxed text-muted">
              Berisi dokumen, versi, arsip fisik, lokasi, peminjaman, persetujuan, monitoring,
              notifikasi, dan audit log. Unduhan ini tercatat di audit log.
            </p>
            <p className="text-[11px] leading-relaxed text-muted">
              Butuh CSV per modul? Gunakan{" "}
              <a href="/reports" className="font-medium text-accent-blue underline-offset-2 hover:underline">
                halaman Laporan
              </a>{" "}
              (ekspor Excel/CSV dan PDF).
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="size-4 text-accent-blue" /> Impor / pulihkan backup
          </CardTitle>
          <CardDescription>
            Masukkan file <code>.json.enc</code> (backup terenkripsi) atau <code>.json</code> (hasil
            ekspor data). Data digabung ke database tanpa duplikasi.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form
            action="/api/backups/import"
            method="post"
            encType="multipart/form-data"
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <Input
              type="file"
              name="file"
              accept=".json,.enc,application/json,application/octet-stream"
              required
              className="sm:flex-1 file:mr-3 file:rounded-md file:border-0 file:bg-navy-50 file:px-2 file:py-1 file:text-[12px] file:font-medium file:text-navy-800"
            />
            <Button type="submit">
              <Upload /> Impor
            </Button>
          </form>
          <ul className="space-y-1 text-[11px] leading-relaxed text-muted">
            <li>
              Baris yang sudah ada (id atau kunci unik sama) dilewati, jadi file yang sama aman
              diimpor berulang kali.
            </li>
            <li>
              Audit log lama tidak ditimpa; entri audit dari backup hanya masuk bila tabel audit
              masih kosong.
            </li>
            <li>
              Akun pengguna yang belum ada akan dibuat tanpa kata sandi dan perlu direset Admin.
            </li>
            <li>Impor berjalan dalam satu transaksi: gagal di tengah berarti tidak ada yang tersimpan.</li>
          </ul>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>Riwayat backup</CardTitle>
          <CardDescription>
            {total === 0
              ? "Belum ada backup. Buat backup pertama untuk menguji unduhan."
              : `${formatNumber(total)} backup tersimpan di server.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-canvas/60">
                <TableHead className="pl-5">Dibuat</TableHead>
                <TableHead>File</TableHead>
                <TableHead className="hidden md:table-cell">Ukuran</TableHead>
                <TableHead className="hidden lg:table-cell">Checksum (awal)</TableHead>
                <TableHead className="hidden sm:table-cell">Oleh</TableHead>
                <TableHead>Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-[12px] text-muted">
                    Belum ada backup tersimpan.
                  </TableCell>
                </TableRow>
              ) : null}
              {records.map((record) => (
                <TableRow key={record.id}>
                  <TableCell className="pl-5 text-[12px] text-navy-900">
                    {formatDateTime(record.createdAt)}
                  </TableCell>
                  <TableCell className="max-w-[220px]">
                    <p className="truncate font-mono text-[11px] text-navy-800">
                      {record.filename}
                    </p>
                    <Badge variant="teal" className="mt-1">
                      {record.encryptionAlgo}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-[12px] text-muted md:table-cell">
                    {formatFileSize(record.sizeBytes)}
                  </TableCell>
                  <TableCell className="hidden font-mono text-[10.5px] text-slate-400 lg:table-cell">
                    {record.checksumSha256.slice(0, 16)}…
                  </TableCell>
                  <TableCell className="hidden text-[12px] text-muted sm:table-cell">
                    {record.createdBy?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <a
                      href={`/api/backups/${record.id}`}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-accent-blue hover:bg-navy-50"
                    >
                      <Download className="size-3.5" /> Unduh
                    </a>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
