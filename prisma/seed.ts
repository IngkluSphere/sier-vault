/**
 * Seed data demonstrasi SIER-Vault.
 * Jalankan: npm run db:seed   (atau npx prisma db seed)
 *
 * Data bersifat ILUSTRASI, bukan data perusahaan nyata.
 * Seed bersifat idempoten: seluruh data domain dihapus lalu dibuat ulang.
 */

import { PrismaClient } from "@prisma/client";
import type {
  Availability,
  BorrowStatus,
  Confidentiality,
  DocumentStatus,
  ExpiryBucket,
  FollowUpStatus,
  NotificationType,
  PhysicalCondition,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { GENESIS_HASH, sha256 } from "../src/lib/security/hash";
import { buildAuditEntry } from "../src/lib/security/audit-chain";

const prisma = new PrismaClient();

const DAY = 86_400_000;
const NOW = new Date();

function at(dayOffset: number, hour = 10): Date {
  const base = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate(), hour, 0, 0, 0);
  return new Date(base.getTime() + dayOffset * DAY);
}

function bucketFor(validUntil: Date | null, followUp?: FollowUpStatus): ExpiryBucket {
  if (!validUntil) return "NONE";
  if (followUp === "BERHASIL_DIPERPANJANG") return "RENEWED";
  const days = Math.round((validUntil.getTime() - at(0).getTime()) / DAY);
  if (days < 0) return "OVERDUE";
  if (days <= 30) return "H30";
  if (days <= 90) return "H90";
  return "NONE";
}

function sanitizeFilePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-");
}

const STORAGE_ROOT = process.env.STORAGE_ROOT ?? "./storage";
const SEED_DIR = path.join(STORAGE_ROOT, "documents", "seed");

async function writeDemoPdf(input: {
  fileName: string;
  docNumber: string;
  title: string;
  pageCount: number;
}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const words = input.title.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > 64) {
      lines.push(current.trim());
      current = word;
    } else {
      current = `${current} ${word}`;
    }
  }
  if (current.trim()) lines.push(current.trim());

  for (let page = 1; page <= input.pageCount; page += 1) {
    const sheet = pdf.addPage([595.28, 841.89]);
    sheet.drawRectangle({
      x: 0,
      y: 811,
      width: 595.28,
      height: 30.89,
      color: rgb(0.039, 0.122, 0.267),
    });
    sheet.drawText("SIER-VAULT", {
      x: 48,
      y: 822,
      size: 11,
      font: bold,
      color: rgb(1, 1, 1),
    });
    sheet.drawText("Arsip Digital - Dokumen Demonstrasi", {
      x: 360,
      y: 822,
      size: 7.5,
      font,
      color: rgb(0.78, 0.85, 0.94),
    });

    sheet.drawText("NOMOR DOKUMEN", {
      x: 48,
      y: 760,
      size: 8,
      font,
      color: rgb(0.39, 0.45, 0.55),
    });
    sheet.drawText(input.docNumber, {
      x: 48,
      y: 742,
      size: 14,
      font: bold,
      color: rgb(0.039, 0.122, 0.267),
    });

    let y = 700;
    for (const line of lines) {
      sheet.drawText(line, {
        x: 48,
        y,
        size: 13,
        font: bold,
        color: rgb(0.06, 0.09, 0.16),
      });
      y -= 20;
    }

    sheet.drawLine({
      start: { x: 48, y: y - 6 },
      end: { x: 547, y: y - 6 },
      thickness: 0.8,
      color: rgb(0.89, 0.91, 0.94),
    });

    const body = [
      "Dokumen ini dibuat otomatis untuk keperluan demonstrasi SIER-Vault.",
      "Isi di bawah ini adalah teks contoh untuk menguji pratinjau PDF dan OCR.",
      "",
      "Para pihak sepakat untuk mematuhi ketentuan yang tercantum pada dokumen",
      "asli yang tersimpan di ruang arsip. Salinan digital ini tidak menggantikan",
      "dokumen fisik asli dan tidak memiliki kekuatan hukum.",
    ];
    let bodyY = y - 34;
    for (const line of body) {
      if (line) {
        sheet.drawText(line, {
          x: 48,
          y: bodyY,
          size: 10,
          font,
          color: rgb(0.2, 0.25, 0.33),
        });
      }
      bodyY -= 16;
    }

    sheet.drawText(`Halaman ${page} dari ${input.pageCount}`, {
      x: 48,
      y: 60,
      size: 9,
      font,
      color: rgb(0.39, 0.45, 0.55),
    });
    sheet.drawText("Dokumen contoh - bukan dokumen hukum yang berlaku", {
      x: 48,
      y: 44,
      size: 8,
      font,
      color: rgb(0.6, 0.65, 0.72),
    });
  }

  const bytes = Buffer.from(await pdf.save());
  await mkdir(SEED_DIR, { recursive: true });
  const fullPath = path.join(SEED_DIR, input.fileName);
  await writeFile(fullPath, bytes);

  return {
    filePath: path.posix.join("documents", "seed", input.fileName),
    sizeBytes: bytes.byteLength,
    checksum: sha256(bytes),
  };
}

// ---------------------------------------------------------------------------
// Spesifikasi data
// ---------------------------------------------------------------------------

type DivisionCode = "KAR" | "HUK" | "UMM" | "TEK" | "KEU";

type DocSpec = {
  docNumber: string;
  title: string;
  category: string;
  division: DivisionCode;
  confidentiality: Confidentiality;
  status: DocumentStatus;
  docDateOffset: number;
  validFromOffset?: number;
  validUntilOffset?: number;
  value?: number;
  picKey?: string;
  uploaderKey: string;
  physical?: {
    boxIndex: number;
    condition?: PhysicalCondition;
    availability?: Availability;
  };
  monitoring?: {
    followUp: FollowUpStatus;
    picKey?: string;
  };
  versions?: number;
  withOcr?: boolean;
  pages?: number;
  notes?: string;
};

const ARCHIVE_DOCUMENTS: DocSpec[] = [
  // --- Kontrak -------------------------------------------------------------
  {
    docNumber: "KTR/2024/0118",
    title: "Perpanjangan Sewa Lahan Blok C-12",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "RAHASIA",
    status: "ARCHIVED",
    docDateOffset: -420,
    validFromOffset: -400,
    validUntilOffset: 24,
    value: 4_500_000_000,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 0 },
    monitoring: { followUp: "DALAM_PROSES", picKey: "hukum" },
    versions: 2,
    withOcr: true,
    pages: 3,
  },
  {
    docNumber: "KTR/2024/0121",
    title: "Jasa Keamanan Kawasan Industri",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "APPROVED",
    docDateOffset: -300,
    validFromOffset: -290,
    validUntilOffset: 78,
    value: 1_800_000_000,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 0 },
    monitoring: { followUp: "BELUM_DITINDAKLANJUTI", picKey: "hukum" },
    withOcr: true,
    pages: 2,
  },
  {
    docNumber: "KTR/2023/0087",
    title: "Pengelolaan Air Bersih Kawasan",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "ARCHIVED",
    docDateOffset: -700,
    validFromOffset: -690,
    validUntilOffset: 210,
    value: 2_400_000_000,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 1 },
    monitoring: { followUp: "BERHASIL_DIPERPANJANG", picKey: "hukum" },
  },
  {
    docNumber: "KTR/2023/0064",
    title: "Sewa Gudang Logistik Blok D",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "RAHASIA",
    status: "EXPIRED",
    docDateOffset: -760,
    validFromOffset: -750,
    validUntilOffset: -18,
    value: 3_200_000_000,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 1, availability: "BORROWED" },
    monitoring: { followUp: "BELUM_DITINDAKLANJUTI", picKey: "hukum" },
    withOcr: true,
    pages: 4,
  },
  {
    docNumber: "KTR/2025/0009",
    title: "Kontrak Katering Karyawan",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "INTERNAL",
    status: "APPROVED",
    docDateOffset: -120,
    validFromOffset: -110,
    validUntilOffset: 62,
    value: 620_000_000,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 2 },
    monitoring: { followUp: "DALAM_PROSES", picKey: "hukum" },
  },
  {
    docNumber: "KTR/2022/0203",
    title: "Jasa Pengolahan Limbah B3",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "ARCHIVED",
    docDateOffset: -980,
    validFromOffset: -970,
    validUntilOffset: 45,
    value: 2_900_000_000,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 2 },
    monitoring: { followUp: "MENUNGGU_PERSETUJUAN", picKey: "hukum" },
  },
  {
    docNumber: "KTR/2023/0150",
    title: "Pemeliharaan Jaringan Listrik Kawasan",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "INTERNAL",
    status: "PENDING_VERIFICATION",
    docDateOffset: -40,
    validFromOffset: -30,
    validUntilOffset: 400,
    value: 1_100_000_000,
    picKey: "hukum",
    uploaderKey: "hukum",
    withOcr: true,
    pages: 2,
  },
  {
    docNumber: "KTR/2025/0033",
    title: "Sewa Peralatan Berat Proyek Blok E",
    category: "KONTRAK",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "DRAFT",
    docDateOffset: -4,
    validFromOffset: 0,
    validUntilOffset: 300,
    value: 780_000_000,
    picKey: "hukum",
    uploaderKey: "hukum",
  },

  // --- Izin ---------------------------------------------------------------
  {
    docNumber: "IZ/2024/0044",
    title: "Izin Lingkungan Kawasan Industri",
    category: "IZIN",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "APPROVED",
    docDateOffset: -500,
    validFromOffset: -490,
    validUntilOffset: 28,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 3 },
    monitoring: { followUp: "DALAM_PROSES", picKey: "hukum" },
    withOcr: true,
  },
  {
    docNumber: "IZ/2023/0012",
    title: "Izin Mendirikan Bangunan Blok B",
    category: "IZIN",
    division: "HUK",
    confidentiality: "INTERNAL",
    status: "EXPIRED",
    docDateOffset: -900,
    validFromOffset: -890,
    validUntilOffset: -40,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 3 },
    monitoring: { followUp: "TIDAK_DIPERPANJANG", picKey: "hukum" },
  },
  {
    docNumber: "IZ/2025/0002",
    title: "Izin Pemanfaatan Air Tanah",
    category: "IZIN",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "ARCHIVED",
    docDateOffset: -260,
    validFromOffset: -250,
    validUntilOffset: 150,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 3 },
    monitoring: { followUp: "BERHASIL_DIPERPANJANG", picKey: "hukum" },
  },
  {
    docNumber: "IZ/2024/0061",
    title: "Sertifikat Laik Fungsi Gedung A",
    category: "IZIN",
    division: "TEK",
    confidentiality: "INTERNAL",
    status: "APPROVED",
    docDateOffset: -640,
    validFromOffset: -630,
    validUntilOffset: 88,
    picKey: "admin",
    uploaderKey: "admin",
    physical: { boxIndex: 4 },
    monitoring: { followUp: "BELUM_DITINDAKLANJUTI", picKey: "admin" },
  },
  {
    docNumber: "IZ/2022/0100",
    title: "Izin Pengelolaan Limbah Domestik",
    category: "IZIN",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "EXPIRED",
    docDateOffset: -1000,
    validFromOffset: -990,
    validUntilOffset: -5,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 4 },
    monitoring: { followUp: "DALAM_PROSES", picKey: "hukum" },
  },
  {
    docNumber: "IZ/2025/0014",
    title: "Izin K3 Ketenagakerjaan",
    category: "IZIN",
    division: "HUK",
    confidentiality: "INTERNAL",
    status: "APPROVED",
    docDateOffset: -60,
    validFromOffset: -55,
    validUntilOffset: 330,
    picKey: "hukum",
    uploaderKey: "hukum",
    monitoring: { followUp: "BELUM_DITINDAKLANJUTI", picKey: "hukum" },
  },

  // --- Sertifikat tanah ----------------------------------------------------
  {
    docNumber: "TNH/2019/0003",
    title: "Sertifikat HGB No. 412 Blok A",
    category: "SERTIFIKAT_TANAH",
    division: "HUK",
    confidentiality: "RAHASIA",
    status: "ARCHIVED",
    docDateOffset: -2100,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 5 },
  },
  {
    docNumber: "TNH/2019/0004",
    title: "Sertifikat HGB No. 413 Blok B",
    category: "SERTIFIKAT_TANAH",
    division: "HUK",
    confidentiality: "RAHASIA",
    status: "ARCHIVED",
    docDateOffset: -2100,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 5 },
  },
  {
    docNumber: "TNH/2020/0007",
    title: "Sertifikat Hak Pakai Kavling C",
    category: "SERTIFIKAT_TANAH",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "PENDING_VERIFICATION",
    docDateOffset: -1700,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 5, condition: "RUSAK_RINGAN" },
  },

  // --- Dokumen legal -------------------------------------------------------
  {
    docNumber: "LGL/2024/0022",
    title: "Akta Perubahan Anggaran Dasar",
    category: "DOKUMEN_LEGAL",
    division: "HUK",
    confidentiality: "INTERNAL",
    status: "APPROVED",
    docDateOffset: -330,
    picKey: "hukum",
    uploaderKey: "admin",
    physical: { boxIndex: 6 },
  },
  {
    docNumber: "LGL/2023/0017",
    title: "Perjanjian Kerahasiaan Vendor Teknologi",
    category: "DOKUMEN_LEGAL",
    division: "HUK",
    confidentiality: "TERBATAS",
    status: "ARCHIVED",
    docDateOffset: -560,
    validFromOffset: -550,
    validUntilOffset: 60,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 6 },
    monitoring: { followUp: "BELUM_DITINDAKLANJUTI", picKey: "hukum" },
  },
  {
    docNumber: "LGL/2025/0005",
    title: "Surat Kuasa Direksi untuk Pengurusan Izin",
    category: "DOKUMEN_LEGAL",
    division: "HUK",
    confidentiality: "RAHASIA",
    status: "APPROVED",
    docDateOffset: -35,
    picKey: "hukum",
    uploaderKey: "hukum",
    physical: { boxIndex: 6, availability: "UNDER_REVIEW" },
  },

  // --- SOP -----------------------------------------------------------------
  {
    docNumber: "SOP/2024/0009",
    title: "SOP Pengelolaan Arsip Fisik",
    category: "SOP",
    division: "UMM",
    confidentiality: "INTERNAL",
    status: "ARCHIVED",
    docDateOffset: -250,
    uploaderKey: "staf",
    physical: { boxIndex: 7 },
  },
  {
    docNumber: "SOP/2025/0003",
    title: "SOP Tanggap Darurat Kebakaran",
    category: "SOP",
    division: "UMM",
    confidentiality: "PUBLIK",
    status: "APPROVED",
    docDateOffset: -90,
    uploaderKey: "staf",
  },

  // --- Operasional ---------------------------------------------------------
  {
    docNumber: "OPS/2024/0130",
    title: "Laporan Operasional Triwulan IV 2024",
    category: "OPERASIONAL",
    division: "UMM",
    confidentiality: "INTERNAL",
    status: "ARCHIVED",
    docDateOffset: -150,
    uploaderKey: "staf",
    physical: { boxIndex: 7, availability: "MISSING" },
  },
  {
    docNumber: "OPS/2025/0064",
    title: "Berita Acara Pemeliharaan Genset",
    category: "OPERASIONAL",
    division: "UMM",
    confidentiality: "INTERNAL",
    status: "PENDING_VERIFICATION",
    docDateOffset: -7,
    uploaderKey: "staf",
  },

  // --- Teknik --------------------------------------------------------------
  {
    docNumber: "TEK/2024/0071",
    title: "Gambar As-Built Jaringan Drainase",
    category: "TEKNIK",
    division: "TEK",
    confidentiality: "TERBATAS",
    status: "APPROVED",
    docDateOffset: -210,
    uploaderKey: "admin",
    physical: { boxIndex: 8, condition: "RUSAK_BERAT" },
  },
  {
    docNumber: "TEK/2025/0008",
    title: "Spesifikasi Teknis Boiler Kawasan",
    category: "TEKNIK",
    division: "TEK",
    confidentiality: "INTERNAL",
    status: "DRAFT",
    docDateOffset: -12,
    uploaderKey: "admin",
  },

  // --- Lainnya -------------------------------------------------------------
  {
    docNumber: "MSN/2025/0001",
    title: "Notulen Rapat Koordinasi Kawasan",
    category: "DOKUMEN_LAINNYA",
    division: "UMM",
    confidentiality: "PUBLIK",
    status: "APPROVED",
    docDateOffset: -3,
    uploaderKey: "staf",
  },
];


// ------------------------ Dataset SIER-10 (data dummy) ---------------------
// Sumber: tabel "Arsip perusahaan sulit ditemukan dan dipantau".
// Hanya DATA yang diganti; dokumen berstatus RAHASIA tetap dipertahankan.

type Sier10Row = {
  code: string;
  jenis: "Kontrak" | "Izin" | "SOP" | "Gambar";
  unit: "Bisnis" | "Hukum" | "Operasi" | "Teknik";
  days: number;
  indexed: "Ya" | "Tidak";
  minutes: number;
  access: "Terbatas" | "Internal";
};

const SIER10_ROWS: Sier10Row[] = [
  { code: "DOC-001", jenis: "Kontrak", unit: "Bisnis", days: 45, indexed: "Tidak", minutes: 21, access: "Terbatas" },
  { code: "DOC-002", jenis: "Izin", unit: "Hukum", days: 28, indexed: "Tidak", minutes: 35, access: "Terbatas" },
  { code: "DOC-003", jenis: "SOP", unit: "Operasi", days: 360, indexed: "Ya", minutes: 3, access: "Internal" },
  { code: "DOC-004", jenis: "Kontrak", unit: "Bisnis", days: 90, indexed: "Tidak", minutes: 18, access: "Terbatas" },
  { code: "DOC-005", jenis: "Izin", unit: "Hukum", days: 12, indexed: "Tidak", minutes: 42, access: "Terbatas" },
  { code: "DOC-006", jenis: "Gambar", unit: "Teknik", days: 420, indexed: "Ya", minutes: 5, access: "Internal" },
  { code: "DOC-007", jenis: "Kontrak", unit: "Bisnis", days: 180, indexed: "Ya", minutes: 6, access: "Terbatas" },
  { code: "DOC-008", jenis: "Izin", unit: "Hukum", days: 65, indexed: "Tidak", minutes: 28, access: "Terbatas" },
  { code: "DOC-009", jenis: "SOP", unit: "Operasi", days: 300, indexed: "Ya", minutes: 4, access: "Internal" },
  { code: "DOC-010", jenis: "Kontrak", unit: "Bisnis", days: 15, indexed: "Tidak", minutes: 31, access: "Terbatas" },
  { code: "DOC-011", jenis: "Izin", unit: "Hukum", days: 200, indexed: "Ya", minutes: 7, access: "Terbatas" },
  { code: "DOC-012", jenis: "Gambar", unit: "Teknik", days: 500, indexed: "Tidak", minutes: 25, access: "Internal" },
  { code: "DOC-013", jenis: "Kontrak", unit: "Bisnis", days: 75, indexed: "Tidak", minutes: 23, access: "Terbatas" },
  { code: "DOC-014", jenis: "Izin", unit: "Hukum", days: 30, indexed: "Tidak", minutes: 34, access: "Terbatas" },
  { code: "DOC-015", jenis: "SOP", unit: "Operasi", days: 410, indexed: "Ya", minutes: 4, access: "Internal" },
];

const SIER10_CATEGORY: Record<Sier10Row["jenis"], string> = {
  Kontrak: "KONTRAK",
  Izin: "IZIN",
  SOP: "SOP",
  Gambar: "TEKNIK",
};

const SIER10_DIVISION: Record<Sier10Row["unit"], DivisionCode> = {
  Bisnis: "HUK",
  Hukum: "HUK",
  Operasi: "UMM",
  Teknik: "TEK",
};

const SIER10_DOCUMENTS: DocSpec[] = SIER10_ROWS.map((row, index) => ({
  docNumber: row.code,
  title: `${row.jenis} ${row.unit} ${row.code}`,
  category: SIER10_CATEGORY[row.jenis],
  division: SIER10_DIVISION[row.unit],
  confidentiality: row.access === "Terbatas" ? "TERBATAS" : "INTERNAL",
  status:
    index % 5 === 2
      ? "PENDING_VERIFICATION"
      : index % 7 === 3
        ? "ARCHIVED"
        : "APPROVED",
  docDateOffset: -(31 + index),
  validFromOffset: -30,
  validUntilOffset: row.days,
  picKey: row.unit === "Operasi" ? "staf" : row.unit === "Teknik" ? "teknisi" : "hukum",
  uploaderKey: "admin",
  physical: { boxIndex: index % 9 },
  monitoring:
    row.days <= 90
      ? {
          followUp:
            index % 3 === 0
              ? "BELUM_DITINDAKLANJUTI"
              : index % 3 === 1
                ? "DALAM_PROSES"
                : "MENUNGGU_PERSETUJUAN",
          picKey: "hukum",
        }
      : undefined,
  versions: index % 3 === 0 ? 2 : 1,
  withOcr: row.indexed === "Ya",
  notes: `Data SIER-10 · waktu pencarian ${row.minutes} menit · akses ${row.access} · terindeks ${row.indexed}`,
}));

// Gabungan: data SIER-10 + dokumen RAHASIA yang dipertahankan.
const DOCUMENTS: DocSpec[] = [
  ...SIER10_DOCUMENTS,
  ...ARCHIVE_DOCUMENTS.filter((doc) => doc.confidentiality === "RAHASIA"),
];

const CATEGORIES = [
  { code: "KONTRAK", name: "Kontrak", requiresExpiry: true, requiresValue: true, sortOrder: 1 },
  { code: "IZIN", name: "Izin", requiresExpiry: true, requiresValue: false, sortOrder: 2 },
  {
    code: "SERTIFIKAT_TANAH",
    name: "Sertifikat Tanah",
    requiresExpiry: false,
    requiresValue: false,
    sortOrder: 3,
  },
  {
    code: "DOKUMEN_LEGAL",
    name: "Dokumen Legal",
    requiresExpiry: false,
    requiresValue: false,
    sortOrder: 4,
  },
  { code: "SOP", name: "SOP", requiresExpiry: false, requiresValue: false, sortOrder: 5 },
  {
    code: "OPERASIONAL",
    name: "Dokumen Operasional",
    requiresExpiry: false,
    requiresValue: false,
    sortOrder: 6,
  },
  {
    code: "TEKNIK",
    name: "Dokumen Teknik",
    requiresExpiry: false,
    requiresValue: false,
    sortOrder: 7,
  },
  {
    code: "DOKUMEN_LAINNYA",
    name: "Dokumen Lainnya",
    requiresExpiry: false,
    requiresValue: false,
    sortOrder: 8,
  },
];

const DIVISIONS = [
  { code: "KAR", name: "Kearsipan" },
  { code: "HUK", name: "Hukum & Bisnis" },
  { code: "UMM", name: "Umum & Operasional" },
  { code: "TEK", name: "Teknik & Pemeliharaan" },
  { code: "KEU", name: "Keuangan" },
];

const USERS = [
  {
    key: "admin",
    name: "Rina Kartika",
    email: "admin@sier-vault.test",
    role: "ADMIN_KEARSIPAN",
    division: "KAR",
  },
  {
    key: "manager",
    name: "Dewi Lestari",
    email: "manager@sier-vault.test",
    role: "MANAGER",
    division: "KAR",
  },
  {
    key: "hukum",
    name: "Andi Prasetyo",
    email: "hukum@sier-vault.test",
    role: "HUKUM_BISNIS",
    division: "HUK",
  },
  {
    key: "staf",
    name: "Budi Santoso",
    email: "staf@sier-vault.test",
    role: "STAF_UMUM",
    division: "UMM",
  },
  {
    key: "teknisi",
    name: "Sari Wulandari",
    email: "teknik@sier-vault.test",
    role: "STAF_UMUM",
    division: "TEK",
  },
];

const DEMO_PASSWORD = "SierVault#2026";

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log("Menghapus data domain lama...");
  await prisma.approvalHistory.deleteMany();
  await prisma.approvalWorkflow.deleteMany();
  await prisma.borrowRecord.deleteMany();
  await prisma.borrowRequest.deleteMany();
  await prisma.documentMovement.deleteMany();
  await prisma.documentHash.deleteMany();
  await prisma.documentMetadata.deleteMany();
  await prisma.physicalArchive.deleteMany();
  await prisma.qrCode.deleteMany();
  await prisma.contractMonitoring.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.documentVersion.deleteMany();
  await prisma.document.deleteMany();
  await prisma.archiveBox.deleteMany();
  await prisma.archiveShelf.deleteMany();
  await prisma.archiveCabinet.deleteMany();
  await prisma.archiveRoom.deleteMany();
  await prisma.archiveBuilding.deleteMany();
  await prisma.user.deleteMany();
  await prisma.division.deleteMany();
  await prisma.company.deleteMany();
  await prisma.role.deleteMany();
  await prisma.documentCategory.deleteMany();
  await prisma.backupRecord.deleteMany();
  await prisma.jobQueue.deleteMany();

  await rm(SEED_DIR, { recursive: true, force: true });

  console.log("Membuat master data...");
  const roles = new Map<string, string>();
  for (const role of [
    { code: "ADMIN_KEARSIPAN", name: "Admin Kearsipan" },
    { code: "MANAGER", name: "Manager" },
    { code: "HUKUM_BISNIS", name: "Divisi Hukum & Bisnis" },
    { code: "STAF_UMUM", name: "Staf Umum" },
  ]) {
    const created = await prisma.role.create({ data: role });
    roles.set(created.code, created.id);
  }

  const company = await prisma.company.create({
    data: {
      code: "KIN",
      name: "PT Kawasan Industri Nusantara",
      address: "Kawasan Industri Nusantara, Sidoarjo, Jawa Timur (data ilustrasi)",
    },
  });

  const divisions = new Map<string, string>();
  for (const division of DIVISIONS) {
    const created = await prisma.division.create({
      data: { ...division, companyId: company.id },
    });
    divisions.set(created.code, created.id);
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const users = new Map<string, { id: string; name: string; email: string }>();
  for (const user of USERS) {
    const created = await prisma.user.create({
      data: {
        name: user.name,
        email: user.email,
        passwordHash,
        roleId: roles.get(user.role)!,
        divisionId: divisions.get(user.division)!,
        lastLoginAt: at(-1, 8),
      },
    });
    users.set(user.key, { id: created.id, name: created.name, email: created.email });
  }

  const categories = new Map<string, string>();
  for (const category of CATEGORIES) {
    const created = await prisma.documentCategory.create({ data: category });
    categories.set(created.code, created.id);
  }

  console.log("Membuat struktur lokasi fisik...");
  const buildingA = await prisma.archiveBuilding.create({
    data: {
      companyId: company.id,
      code: "GDA",
      name: "Gedung Arsip Pusat",
      address: "Jl. Industri Raya No. 12 (ilustrasi)",
    },
  });
  const buildingB = await prisma.archiveBuilding.create({
    data: {
      companyId: company.id,
      code: "GDB",
      name: "Gedung Administrasi",
      address: "Jl. Industri Raya No. 14 (ilustrasi)",
    },
  });

  const roomA1 = await prisma.archiveRoom.create({
    data: { buildingId: buildingA.id, code: "R01", name: "Ruang Arsip Legal", floor: "Lantai 2" },
  });
  const roomA2 = await prisma.archiveRoom.create({
    data: { buildingId: buildingA.id, code: "R02", name: "Ruang Arsip Operasional", floor: "Lantai 2" },
  });
  const roomB1 = await prisma.archiveRoom.create({
    data: { buildingId: buildingB.id, code: "R01", name: "Ruang Dokumen Teknik", floor: "Lantai 3" },
  });

  const roomCodes = [
    { room: roomA1, prefix: "A2" },
    { room: roomA2, prefix: "A3" },
    { room: roomB1, prefix: "B3" },
  ];

  const boxes: { id: string; code: string }[] = [];
  let boxSequence = 0;
  for (const { room, prefix } of roomCodes) {
    const cabinet = await prisma.archiveCabinet.create({
      data: { roomId: room.id, code: `LM-${prefix}`, name: `Lemari ${prefix}` },
    });
    const shelf = await prisma.archiveShelf.create({
      data: { cabinetId: cabinet.id, code: `RK-01`, name: "Rak 01" },
    });
    for (let index = 1; index <= 3; index += 1) {
      const code = `${prefix}-BOKS-${String(index).padStart(2, "0")}`;
      const box = await prisma.archiveBox.create({
        data: {
          shelfId: shelf.id,
          code,
          name: `Boks ${prefix}.${index}`,
          capacity: 25,
        },
      });
      boxes.push({ id: box.id, code });
      boxSequence += 1;
    }
  }

  console.log(`Membuat ${DOCUMENTS.length} dokumen + berkas PDF...`);
  const documentIdsByNumber = new Map<string, string>();
  const physicalByDocNumber = new Map<string, { id: string; code: string; documentId: string }>();

  let sequence = 0;
  for (const spec of DOCUMENTS) {
    sequence += 1;
    const uploader = users.get(spec.uploaderKey)!;
    const pic = users.get(spec.picKey ?? spec.uploaderKey) ?? uploader;
    const validFrom = spec.validFromOffset !== undefined ? at(spec.validFromOffset) : null;
    const validUntil = spec.validUntilOffset !== undefined ? at(spec.validUntilOffset) : null;

    const document = await prisma.document.create({
      data: {
        docNumber: spec.docNumber,
        title: spec.title,
        categoryId: categories.get(spec.category)!,
        divisionId: divisions.get(spec.division)!,
        companyId: company.id,
        confidentiality: spec.confidentiality,
        status: spec.status,
        docDate: at(spec.docDateOffset),
        validFrom,
        validUntil,
        contractValue: spec.value ?? null,
        picUserId: pic.id,
        uploaderId: uploader.id,
        notes: spec.notes,
        createdAt: at(spec.docDateOffset + 2, 9),
        updatedAt: at(spec.docDateOffset + 3, 11),
      },
    });
    documentIdsByNumber.set(document.docNumber, document.id);

    const versionCount = spec.versions ?? 1;
    let currentVersionId = "";

    for (let versionNo = 1; versionNo <= versionCount; versionNo += 1) {
      const fileName = `${sanitizeFilePart(spec.docNumber)}-v${versionNo}.pdf`;
      const file = await writeDemoPdf({
        fileName,
        docNumber: spec.docNumber,
        title: spec.title,
        pageCount: spec.pages ?? 1 + (versionNo % 2),
      });

      const version = await prisma.documentVersion.create({
        data: {
          documentId: document.id,
          versionNo,
          filePath: file.filePath,
          fileName,
          mimeType: "application/pdf",
          sizeBytes: file.sizeBytes,
          checksumSha256: file.checksum,
          uploadedById: uploader.id,
          changeNote:
            versionNo === 1 ? "Unggahan awal" : "Revisi pasal 4 dan lampiran biaya",
          isCurrent: versionNo === versionCount,
          ocrText:
            spec.withOcr && versionNo === versionCount
              ? `Dokumen ${spec.docNumber} ${spec.title}. Nomor dokumen ${spec.docNumber}. ` +
                `Berlaku sampai ${validUntil ? validUntil.toISOString().slice(0, 10) : "-"}. ` +
                `Nilai kontrak Rp ${(spec.value ?? 0).toLocaleString("id-ID")}.`
              : null,
          ocrConfidence: spec.withOcr && versionNo === versionCount ? 91.4 : null,
          ocrProcessedAt: spec.withOcr && versionNo === versionCount ? at(spec.docDateOffset + 2, 10) : null,
          createdAt: at(spec.docDateOffset + 2 + versionNo, 9),
        },
      });
      currentVersionId = version.id;

      const hash = await prisma.documentHash.create({
        data: {
          documentId: document.id,
          versionId: version.id,
          hashSha256: file.checksum,
          hmacSignature: sha256(`${file.checksum}:${process.env.AUDIT_HMAC_KEY ?? ""}`),
          verifyStatus: "VALID",
          verifiedAt: at(spec.docDateOffset + 2, 10),
          verifiedById: users.get("admin")!.id,
          createdAt: at(spec.docDateOffset + 2, 9),
        },
      });
      void hash;
    }

    if (spec.withOcr) {
      await prisma.documentMetadata.createMany({
        data: [
          {
            documentId: document.id,
            key: "nama_perusahaan",
            value: "PT Kawasan Industri Nusantara",
            source: "OCR",
            confidence: 94.2,
          },
          {
            documentId: document.id,
            key: "nilai_kontrak_terbaca",
            value: `Rp ${(spec.value ?? 0).toLocaleString("id-ID")}`,
            source: "OCR",
            confidence: 88.7,
          },
        ],
      });
    }

    if (spec.status === "PENDING_VERIFICATION") {
      const workflow = await prisma.approvalWorkflow.create({
        data: {
          documentId: document.id,
          versionId: currentVersionId,
          status: "PENDING_VERIFICATION",
          currentStep: 1,
          submittedById: uploader.id,
          submittedAt: at(spec.docDateOffset + 3, 9),
        },
      });
      await prisma.approvalHistory.create({
        data: {
          workflowId: workflow.id,
          step: 1,
          action: "SUBMITTED",
          actorId: uploader.id,
          note: "Diajukan untuk verifikasi Admin Kearsipan",
          createdAt: at(spec.docDateOffset + 3, 9),
        },
      });
    }

    if (spec.status === "ARCHIVED" || spec.status === "APPROVED") {
      const workflow = await prisma.approvalWorkflow.create({
        data: {
          documentId: document.id,
          versionId: currentVersionId,
          status: spec.status === "ARCHIVED" ? "ARCHIVED" : "APPROVED",
          currentStep: 2,
          submittedById: uploader.id,
          submittedAt: at(spec.docDateOffset + 3, 9),
          decidedById: users.get("admin")!.id,
          decidedAt: at(spec.docDateOffset + 4, 10),
          decisionNote: "Dokumen sesuai ketentuan pengarsipan.",
        },
      });
      await prisma.approvalHistory.createMany({
        data: [
          {
            workflowId: workflow.id,
            step: 1,
            action: "SUBMITTED",
            actorId: uploader.id,
            note: "Diajukan untuk verifikasi",
            createdAt: at(spec.docDateOffset + 3, 9),
          },
          {
            workflowId: workflow.id,
            step: 2,
            action: "APPROVED",
            actorId: users.get("admin")!.id,
            note: "Disetujui dan diarsipkan",
            createdAt: at(spec.docDateOffset + 4, 10),
          },
        ],
      });
    }

    if (spec.physical) {
      const box = boxes[Math.min(spec.physical.boxIndex, boxes.length - 1)];
      const physicalCode = `ARS-${sanitizeFilePart(box.code)}-${String(sequence).padStart(3, "0")}`;

      const archive = await prisma.physicalArchive.create({
        data: {
          documentId: document.id,
          physicalCode,
          availability: spec.physical.availability ?? "STORED",
          condition: spec.physical.condition ?? "BAIK",
          boxId: box.id,
          custodianUserId: users.get("admin")!.id,
          lastCheckedAt: at(-30, 14),
        },
      });
      physicalByDocNumber.set(spec.docNumber, {
        id: archive.id,
        code: physicalCode,
        documentId: document.id,
      });

      await prisma.qrCode.create({
        data: {
          code: physicalCode,
          entityType: "PHYSICAL_ARCHIVE",
          entityId: archive.id,
          imagePath: null,
        },
      });

      if (sequence % 7 === 0) {
        await prisma.documentMovement.create({
          data: {
            physicalArchiveId: archive.id,
            documentId: document.id,
            fromBoxId: boxes[Math.max(0, spec.physical.boxIndex - 1)]?.id ?? null,
            toBoxId: box.id,
            movedById: users.get("admin")!.id,
            reason: "RELOCATION",
            movedAt: at(-45, 13),
            notes: "Penataan ulang boks setelah audit internal",
          },
        });
      }
    }

    if (spec.monitoring && validUntil) {
      const bucket = bucketFor(spec.validUntilOffset !== undefined ? validUntil : null, spec.monitoring.followUp);
      const isAtRisk =
        Boolean(spec.value) &&
        ["H90", "H30", "OVERDUE"].includes(bucket) &&
        ["BELUM_DITINDAKLANJUTI", "DALAM_PROSES", "MENUNGGU_PERSETUJUAN"].includes(
          spec.monitoring.followUp,
        );

      await prisma.contractMonitoring.create({
        data: {
          documentId: document.id,
          picUserId: users.get(spec.monitoring.picKey ?? "hukum")!.id,
          bucket,
          followUpStatus: spec.monitoring.followUp,
          exposureValue: spec.value ?? 0,
          isRevenueAtRisk: isAtRisk,
          lastCheckedAt: at(0, 6),
          nextCheckAt: at(1, 6),
        },
      });
    }
  }

  console.log("Membuat data peminjaman...");
  const borrowSeeds: {
    documentNumber: string;
    requester: string;
    status: BorrowStatus;
    purpose: string;
    fromOffset: number;
    untilOffset: number;
    dueOffset?: number;
    returnedOffset?: number;
    handover?: boolean;
    overdue?: boolean;
  }[] = [
    {
      documentNumber: "KTR/2023/0064",
      requester: "hukum",
      status: "HANDED_OVER",
      purpose: "Pemeriksaan klausul perpanjangan oleh tim legal",
      fromOffset: -12,
      untilOffset: -3,
      dueOffset: -3,
      handover: true,
      overdue: true,
    },
    {
      documentNumber: "KTR/2024/0118",
      requester: "staf",
      status: "SUBMITTED",
      purpose: "Menyalin lampiran nilai kontrak untuk rapat anggaran",
      fromOffset: 1,
      untilOffset: 5,
    },
    {
      documentNumber: "TNH/2019/0003",
      requester: "hukum",
      status: "APPROVED",
      purpose: "Verifikasi batas lahan dengan BPN",
      fromOffset: 2,
      untilOffset: 7,
    },
    {
      documentNumber: "DOC-003",
      requester: "staf",
      status: "RETURNED",
      purpose: "Sosialisasi SOP pengarsipan ke tim umum",
      fromOffset: -20,
      untilOffset: -15,
      dueOffset: -15,
      returnedOffset: -16,
      handover: true,
    },
  ];

  let borrowSequence = 1;
  for (const seed of borrowSeeds) {
    const physical = physicalByDocNumber.get(seed.documentNumber);
    const documentId = documentIdsByNumber.get(seed.documentNumber);
    if (!physical || !documentId) continue;

    const requester = users.get(seed.requester)!;
    const request = await prisma.borrowRequest.create({
      data: {
        requestNo: `PJM/${NOW.getFullYear()}/${String(borrowSequence).padStart(4, "0")}`,
        documentId,
        physicalArchiveId: physical.id,
        requesterId: requester.id,
        divisionId: divisions.get(seed.requester === "hukum" ? "HUK" : "UMM")!,
        purpose: seed.purpose,
        requestedFrom: at(seed.fromOffset),
        requestedUntil: at(seed.untilOffset),
        status: seed.status,
        reviewedById: seed.status === "SUBMITTED" ? null : users.get("admin")!.id,
        reviewedAt: seed.status === "SUBMITTED" ? null : at(seed.fromOffset - 1, 15),
        reviewNote:
          seed.status === "SUBMITTED"
            ? null
            : seed.status === "RETURNED"
              ? "Dikembalikan dengan kondisi baik."
              : "Disetujui, dokumen diserahkan sesuai jadwal.",
        createdAt: at(seed.fromOffset - 2, 9),
      },
    });
    borrowSequence += 1;

    if (seed.handover && seed.dueOffset !== undefined) {
      await prisma.borrowRecord.create({
        data: {
          borrowRequestId: request.id,
          handoverById: users.get("admin")!.id,
          handoverAt: at(seed.fromOffset, 10),
          dueAt: at(seed.dueOffset, 16),
          returnedAt: seed.returnedOffset !== undefined ? at(seed.returnedOffset, 11) : null,
          receivedById: seed.returnedOffset !== undefined ? users.get("admin")!.id : null,
          returnCondition: seed.returnedOffset !== undefined ? "BAIK" : null,
          conditionNote:
            seed.returnedOffset !== undefined ? "Kondisi dokumen baik, tidak ada halaman hilang." : null,
          overdueFlag: Boolean(seed.overdue),
        },
      });
    }
  }

  console.log("Membuat notifikasi...");
  const notifications: {
    userKey: string;
    type: NotificationType;
    title: string;
    message: string;
    entityType?: string;
    entityId?: string;
    isRead?: boolean;
    hoursAgo: number;
  }[] = [
    {
      userKey: "admin",
      type: "DOCUMENT_PENDING_VERIFICATION",
      title: "3 dokumen menunggu verifikasi",
      message:
        "Beberapa dokumen menunggu keputusan verifikasi Admin Kearsipan.",
      entityType: "DOCUMENT",
      hoursAgo: 5,
    },
    {
      userKey: "admin",
      type: "BORROW_SUBMITTED",
      title: "Pengajuan peminjaman baru",
      message: "Budi Santoso mengajukan peminjaman KTR/2024/0118 untuk rapat anggaran.",
      entityType: "BORROW_REQUEST",
      hoursAgo: 9,
    },
    {
      userKey: "admin",
      type: "CONTRACT_OVERDUE",
      title: "Kontrak overdue: Sewa Gudang Logistik Blok D",
      message: "KTR/2023/0064 telah melewati masa berlaku 18 hari dan belum ditindaklanjuti.",
      entityType: "DOCUMENT",
      hoursAgo: 26,
      isRead: true,
    },
    {
      userKey: "hukum",
      type: "DOCUMENT_EXPIRING",
      title: "Kontrak H-24: Perpanjangan Sewa Lahan Blok C-12",
      message:
        "KTR/2024/0118 berakhir dalam 24 hari. Status tindak lanjut: dalam proses (PIC Andi Prasetyo).",
      entityType: "DOCUMENT",
      hoursAgo: 3,
    },
    {
      userKey: "hukum",
      type: "CONTRACT_OVERDUE",
      title: "1 kontrak overdue perlu keputusan",
      message: "KTR/2023/0064 sudah lewat 18 hari. Nilai eksposur Rp 3.200.000.000.",
      entityType: "DOCUMENT",
      hoursAgo: 22,
    },
    {
      userKey: "hukum",
      type: "BORROW_APPROVED",
      title: "Peminjaman disetujui",
      message: "Pengajuan TNH/2019/0003 disetujui. Silakan ambil di Gedung Arsip Pusat.",
      entityType: "BORROW_REQUEST",
      hoursAgo: 40,
      isRead: true,
    },
    {
      userKey: "staf",
      type: "BORROW_APPROVED",
      title: "Pengajuan peminjaman sedang ditinjau",
      message: "Pengajuan KTR/2024/0118 sudah diterima Admin Kearsipan.",
      entityType: "BORROW_REQUEST",
      hoursAgo: 8,
    },
    {
      userKey: "staf",
      type: "BORROW_DUE_REMINDER",
      title: "Pengingat pengembalian",
      message: "Dokumen SOP/2024/0009 telah dikembalikan pada 16 hari lalu. Terima kasih.",
      entityType: "BORROW_REQUEST",
      hoursAgo: 380,
      isRead: true,
    },
    {
      userKey: "staf",
      type: "DOCUMENT_CHANGED",
      title: "Dokumen diperbarui",
      message: "Metadata OPS/2025/0064 diperbarui oleh Admin Kearsipan.",
      entityType: "DOCUMENT",
      hoursAgo: 30,
    },
  ];

  for (const notification of notifications) {
    const user = users.get(notification.userKey)!;
    await prisma.notification.create({
      data: {
        userId: user.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        entityType: notification.entityType ?? null,
        entityId: notification.entityId ?? null,
        isRead: notification.isRead ?? false,
        readAt: notification.isRead ? at(-1, 9) : null,
        createdAt: new Date(NOW.getTime() - notification.hoursAgo * 3_600_000),
      },
    });
  }

  console.log("Membuat audit log ber-hash-chain...");
  const auditSeeds: {
    actorKey: string;
    action: string;
    entityType?: string;
    entityId?: string;
    description: string;
    hoursAgo: number;
  }[] = [
    {
      actorKey: "admin",
      action: "LOGIN",
      entityType: "USER",
      description: "Masuk sebagai Admin Kearsipan",
      hoursAgo: 72,
    },
    {
      actorKey: "admin",
      action: "DOCUMENT_CREATED",
      entityType: "DOCUMENT",
      description: "Mengunggah KTR/2024/0118 versi 2",
      hoursAgo: 70,
    },
    {
      actorKey: "hukum",
      action: "LOGIN",
      entityType: "USER",
      description: "Masuk sebagai Divisi Hukum & Bisnis",
      hoursAgo: 68,
    },
    {
      actorKey: "hukum",
      action: "BORROW_REQUESTED",
      entityType: "BORROW_REQUEST",
      description: "Mengajukan peminjaman TNH/2019/0003",
      hoursAgo: 66,
    },
    {
      actorKey: "admin",
      action: "BORROW_APPROVED",
      entityType: "BORROW_REQUEST",
      description: "Menyetujui peminjaman TNH/2019/0003",
      hoursAgo: 64,
    },
    {
      actorKey: "admin",
      action: "HASH_VERIFIED",
      entityType: "DOCUMENT_VERSION",
      description: "Verifikasi checksum KTR/2024/0118 v2: VALID",
      hoursAgo: 48,
    },
    {
      actorKey: "staf",
      action: "LOGIN",
      entityType: "USER",
      description: "Masuk sebagai Staf Umum",
      hoursAgo: 30,
    },
    {
      actorKey: "staf",
      action: "DOCUMENT_PREVIEWED",
      entityType: "DOCUMENT",
      description: "Membuka pratinjau SOP/2025/0003",
      hoursAgo: 29,
    },
    {
      actorKey: "admin",
      action: "PHYSICAL_MOVED",
      entityType: "PHYSICAL_ARCHIVE",
      description: "Memindahkan arsip KTR/2024/0121 ke boks A2-BOKS-01",
      hoursAgo: 26,
    },
    {
      actorKey: "hukum",
      action: "DOCUMENT_UPDATED",
      entityType: "DOCUMENT",
      description: "Memperbarui PIC dan tanggal berlaku KTR/2022/0203",
      hoursAgo: 22,
    },
    {
      actorKey: "admin",
      action: "DOCUMENT_DOWNLOADED",
      entityType: "DOCUMENT",
      description: "Mengunduh salinan TNH/2019/0003 (watermark aktif)",
      hoursAgo: 12,
    },
    {
      actorKey: "admin",
      action: "LOGIN_FAILED",
      entityType: "USER",
      description: "Percobaan masuk gagal untuk admin@sier-vault.test",
      hoursAgo: 9,
    },
    {
      actorKey: "hukum",
      action: "LOGIN",
      entityType: "USER",
      description: "Masuk sebagai Divisi Hukum & Bisnis",
      hoursAgo: 4,
    },
    {
      actorKey: "staf",
      action: "BORROW_REQUESTED",
      entityType: "BORROW_REQUEST",
      description: "Mengajukan peminjaman KTR/2024/0118",
      hoursAgo: 2,
    },
  ];

  let previousHash = GENESIS_HASH;
  for (const entry of auditSeeds) {
    const actor = users.get(entry.actorKey)!;
    const createdAt = new Date(NOW.getTime() - entry.hoursAgo * 3_600_000);
    const chain = buildAuditEntry({
      prevHash: previousHash,
      actorId: actor.id,
      actorLabel: actor.email,
      action: entry.action,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      description: entry.description,
      metadata: { source: "seed" },
      ipAddress: "127.0.0.1",
      userAgent: "seed-script",
      createdAt,
    });

    await prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorLabel: actor.email,
        action: entry.action,
        entityType: entry.entityType ?? null,
        entityId: entry.entityId ?? null,
        description: entry.description,
        metadata: { source: "seed" },
        ipAddress: "127.0.0.1",
        userAgent: "seed-script",
        prevHash: previousHash,
        entryHash: chain.entryHash,
        hmacSignature: chain.hmacSignature,
        createdAt,
      },
    });

    previousHash = chain.entryHash;
  }

  const counts = {
    roles: await prisma.role.count(),
    users: await prisma.user.count(),
    documents: await prisma.document.count(),
    versions: await prisma.documentVersion.count(),
    physical: await prisma.physicalArchive.count(),
    borrowRequests: await prisma.borrowRequest.count(),
    monitoring: await prisma.contractMonitoring.count(),
    notifications: await prisma.notification.count(),
    auditLogs: await prisma.auditLog.count(),
  };

  console.log("\nSeed selesai:");
  console.table(counts);

  console.log("\nAkun demo (kata sandi: " + DEMO_PASSWORD + "):");
  for (const user of USERS) {
    console.log(` - ${user.email.padEnd(28)} ${user.role.padEnd(16)} ${user.division}`);
  }
  console.log("\nCatatan: seluruh dokumen bersifat ilustrasi, bukan dokumen hukum nyata.");
}

main()
  .catch((error) => {
    console.error("Seed gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
