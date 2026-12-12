import "server-only";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/lib/db";
import { formatDate, formatDateTime, formatRupiah, toNumber } from "@/lib/utils/format";
import { BUCKET_LABELS } from "@/lib/services/monitoring";
import { FOLLOW_UP_LABELS } from "@/lib/utils/labels";
import { canViewBoxLocation, type RoleCode } from "@/lib/auth/roles";

export type ReportColumn = { key: string; label: string; weight?: number };
export type ReportRow = Record<string, string>;

export const REPORT_KEYS = [
  "documents",
  "digital",
  "physical",
  "categories",
  "locations",
  "borrowings",
  "returns",
  "expired",
  "revenue-risk",
  "audit",
] as const;

export type ReportKey = (typeof REPORT_KEYS)[number];

export type ReportViewer = { role: RoleCode };

export type ReportDefinition = {
  key: ReportKey;
  title: string;
  description: string;
  adminOnly?: boolean;
  columns: ReportColumn[];
  load: (viewer?: ReportViewer) => Promise<ReportRow[]>;
};

function boxPath(box: {
  shelf: { name: string; cabinet: { name: string; room: { name: string; building: { name: string } } } };
}): string {
  const { shelf } = box;
  return [shelf.cabinet.room.building.name, shelf.cabinet.room.name, shelf.cabinet.name, shelf.name].join(" › ");
}

export const REPORTS: Record<ReportKey, ReportDefinition> = {
  documents: {
    key: "documents",
    title: "Laporan Seluruh Arsip",
    description: "Semua dokumen aktif beserta kategori, divisi, status, dan masa berlaku.",
    columns: [
      { key: "docNumber", label: "Nomor", weight: 1.3 },
      { key: "title", label: "Nama Dokumen", weight: 2.2 },
      { key: "category", label: "Kategori", weight: 1 },
      { key: "division", label: "Divisi", weight: 1.1 },
      { key: "confidentiality", label: "Kerahasiaan", weight: 0.9 },
      { key: "status", label: "Status", weight: 0.9 },
      { key: "validUntil", label: "Berlaku s/d", weight: 0.9 },
      { key: "value", label: "Nilai", weight: 1.1 },
    ],
    load: async () => {
      const rows = await prisma.document.findMany({
        where: { deletedAt: null },
        orderBy: { docNumber: "asc" },
        include: { category: true, division: true },
      });
      return rows.map((row) => ({
        docNumber: row.docNumber,
        title: row.title,
        category: row.category.name,
        division: row.division.name,
        confidentiality: row.confidentiality,
        status: row.status,
        validUntil: formatDate(row.validUntil),
        value: row.contractValue ? formatRupiah(row.contractValue) : "-",
      }));
    },
  },

  digital: {
    key: "digital",
    title: "Laporan Dokumen Digital",
    description: "Versi aktif setiap dokumen digital beserta checksum dan pengunggah.",
    columns: [
      { key: "docNumber", label: "Nomor", weight: 1.3 },
      { key: "title", label: "Nama Dokumen", weight: 2.2 },
      { key: "version", label: "Versi", weight: 0.5 },
      { key: "fileName", label: "Berkas", weight: 1.8 },
      { key: "size", label: "Ukuran", weight: 0.7 },
      { key: "checksum", label: "SHA-256 (awal)", weight: 1.4 },
      { key: "uploadedBy", label: "Diunggah", weight: 1.1 },
    ],
    load: async () => {
      const rows = await prisma.documentVersion.findMany({
        where: { isCurrent: true, document: { deletedAt: null } },
        orderBy: { document: { docNumber: "asc" } },
        include: {
          document: { select: { docNumber: true, title: true } },
          uploadedBy: { select: { name: true } },
        },
      });
      return rows.map((row) => ({
        docNumber: row.document.docNumber,
        title: row.document.title,
        version: `v${row.versionNo}`,
        fileName: row.fileName,
        size: `${(row.sizeBytes / 1024).toFixed(0)} KB`,
        checksum: `${row.checksumSha256.slice(0, 16)}…`,
        uploadedBy: `${row.uploadedBy.name} · ${formatDate(row.createdAt)}`,
      }));
    },
  },

  physical: {
    key: "physical",
    title: "Laporan Dokumen Fisik",
    description: "Arsip asli, lokasi boks, kondisi, status, dan penanggung jawab.",
    columns: [
      { key: "code", label: "Kode Fisik", weight: 1.2 },
      { key: "docNumber", label: "Nomor Dokumen", weight: 1.2 },
      { key: "title", label: "Nama Dokumen", weight: 2 },
      { key: "location", label: "Lokasi", weight: 2.4 },
      { key: "condition", label: "Kondisi", weight: 0.8 },
      { key: "availability", label: "Status", weight: 0.8 },
      { key: "custodian", label: "PJ", weight: 0.9 },
    ],
    load: async (viewer) => {
      const canSeeLocation = viewer ? canViewBoxLocation(viewer.role) : false;
      const rows = await prisma.physicalArchive.findMany({
        where: { deletedAt: null, document: { deletedAt: null } },
        orderBy: { physicalCode: "asc" },
        include: {
          document: { select: { docNumber: true, title: true, status: true } },
          custodian: { select: { name: true } },
          box: {
            include: {
              shelf: { include: { cabinet: { include: { room: { include: { building: true } } } } } },
            },
          },
        },
      });
      return rows.map((row) => ({
        code: row.physicalCode,
        docNumber: row.document.docNumber,
        title: row.document.title,
        location: canSeeLocation
          ? row.box
            ? `${boxPath(row.box)} › ${row.box.name}`
            : "Belum ditempatkan"
          : "Tersembunyi - butuh persetujuan Admin",
        condition: row.condition,
        availability: row.availability,
        custodian: row.custodian?.name ?? "-",
      }));
    },
  },

  categories: {
    key: "categories",
    title: "Laporan per Kategori",
    description: "Jumlah dokumen dan total nilai kontrak per kategori.",
    columns: [
      { key: "category", label: "Kategori", weight: 2 },
      { key: "code", label: "Kode", weight: 1 },
      { key: "count", label: "Jumlah Dokumen", weight: 1 },
      { key: "value", label: "Total Nilai", weight: 1.5 },
    ],
    load: async () => {
      const categories = await prisma.documentCategory.findMany({
        orderBy: { sortOrder: "asc" },
        include: { documents: { where: { deletedAt: null }, select: { contractValue: true } } },
      });
      return categories.map((category) => ({
        category: category.name,
        code: category.code,
        count: String(category.documents.length),
        value: formatRupiah(
          category.documents.reduce((sum, doc) => sum + toNumber(doc.contractValue), 0),
        ),
      }));
    },
  },

  locations: {
    key: "locations",
    title: "Laporan Lokasi Penyimpanan",
    description: "Boks beserta jalur lokasi, kapasitas, dan isi aktifnya.",
    columns: [
      { key: "building", label: "Gedung", weight: 1.4 },
      { key: "room", label: "Ruangan", weight: 1.4 },
      { key: "cabinet", label: "Lemari", weight: 1 },
      { key: "shelf", label: "Rak", weight: 0.8 },
      { key: "box", label: "Boks", weight: 0.9 },
      { key: "capacity", label: "Kapasitas", weight: 0.7 },
      { key: "filled", label: "Terisi", weight: 0.6 },
    ],
    load: async () => {
      const boxes = await prisma.archiveBox.findMany({
        where: { deletedAt: null },
        orderBy: { code: "asc" },
        include: {
          shelf: { include: { cabinet: { include: { room: { include: { building: true } } } } } },
          archives: { where: { deletedAt: null }, select: { id: true } },
        },
      });
      return boxes.map((box) => ({
        building: box.shelf.cabinet.room.building.name,
        room: box.shelf.cabinet.room.name,
        cabinet: box.shelf.cabinet.name,
        shelf: box.shelf.name,
        box: box.name,
        capacity: String(box.capacity),
        filled: String(box.archives.length),
      }));
    },
  },

  borrowings: {
    key: "borrowings",
    title: "Laporan Peminjaman",
    description: "Seluruh pengajuan peminjaman dokumen asli beserta statusnya.",
    columns: [
      { key: "requestNo", label: "No. Pengajuan", weight: 1.1 },
      { key: "docNumber", label: "Dokumen", weight: 1.2 },
      { key: "requester", label: "Pemohon", weight: 1.1 },
      { key: "division", label: "Divisi", weight: 1 },
      { key: "status", label: "Status", weight: 0.9 },
      { key: "period", label: "Rencana Pinjam", weight: 1.3 },
      { key: "createdAt", label: "Diajukan", weight: 0.9 },
    ],
    load: async () => {
      const rows = await prisma.borrowRequest.findMany({
        orderBy: { requestNo: "asc" },
        include: {
          document: { select: { docNumber: true } },
          requester: { select: { name: true } },
          division: { select: { name: true } },
        },
      });
      return rows.map((row) => ({
        requestNo: row.requestNo,
        docNumber: row.document.docNumber,
        requester: row.requester.name,
        division: row.division.name,
        status: row.status,
        period: `${formatDate(row.requestedFrom)} - ${formatDate(row.requestedUntil)}`,
        createdAt: formatDate(row.createdAt),
      }));
    },
  },

  returns: {
    key: "returns",
    title: "Laporan Pengembalian",
    description: "Peminjaman yang sudah dikembalikan, kondisi, dan keterlambatannya.",
    columns: [
      { key: "requestNo", label: "No. Pengajuan", weight: 1.1 },
      { key: "docNumber", label: "Dokumen", weight: 1.2 },
      { key: "requester", label: "Peminjam", weight: 1.1 },
      { key: "handoverAt", label: "Diserahkan", weight: 0.9 },
      { key: "dueAt", label: "Jatuh Tempo", weight: 0.9 },
      { key: "returnedAt", label: "Dikembalikan", weight: 0.9 },
      { key: "condition", label: "Kondisi", weight: 0.8 },
      { key: "overdue", label: "Terlambat", weight: 0.6 },
    ],
    load: async () => {
      const rows = await prisma.borrowRecord.findMany({
        where: { returnedAt: { not: null } },
        orderBy: { returnedAt: "desc" },
        include: {
          borrowRequest: {
            include: {
              document: { select: { docNumber: true } },
              requester: { select: { name: true } },
            },
          },
        },
      });
      return rows.map((row) => ({
        requestNo: row.borrowRequest.requestNo,
        docNumber: row.borrowRequest.document.docNumber,
        requester: row.borrowRequest.requester.name,
        handoverAt: formatDate(row.handoverAt),
        dueAt: formatDate(row.dueAt),
        returnedAt: formatDate(row.returnedAt),
        condition: row.returnCondition ?? "-",
        overdue: row.overdueFlag ? "Ya" : "Tidak",
      }));
    },
  },

  expired: {
    key: "expired",
    title: "Laporan Dokumen Kedaluwarsa",
    description: "Dokumen dengan masa berlaku sudah lewat.",
    columns: [
      { key: "docNumber", label: "Nomor", weight: 1.3 },
      { key: "title", label: "Nama Dokumen", weight: 2.2 },
      { key: "category", label: "Kategori", weight: 1 },
      { key: "division", label: "Divisi", weight: 1.1 },
      { key: "validUntil", label: "Berlaku s/d", weight: 0.9 },
      { key: "status", label: "Status", weight: 0.9 },
    ],
    load: async () => {
      const rows = await prisma.document.findMany({
        where: { deletedAt: null, validUntil: { lt: new Date() } },
        orderBy: { validUntil: "asc" },
        include: { category: true, division: true },
      });
      return rows.map((row) => ({
        docNumber: row.docNumber,
        title: row.title,
        category: row.category.name,
        division: row.division.name,
        validUntil: formatDate(row.validUntil),
        status: row.status,
      }));
    },
  },

  "revenue-risk": {
    key: "revenue-risk",
    title: "Laporan Revenue at Risk",
    description: "Kontrak H-90/H-30/lewat tempo yang belum ditindaklanjuti tuntas.",
    columns: [
      { key: "docNumber", label: "Nomor", weight: 1.3 },
      { key: "title", label: "Nama Dokumen", weight: 2.1 },
      { key: "bucket", label: "Bucket", weight: 0.8 },
      { key: "value", label: "Nilai Kontrak", weight: 1.2 },
      { key: "followUp", label: "Tindak Lanjut", weight: 1.2 },
      { key: "pic", label: "PIC", weight: 0.9 },
    ],
    load: async () => {
      const rows = await prisma.contractMonitoring.findMany({
        where: { isRevenueAtRisk: true, document: { deletedAt: null } },
        orderBy: { exposureValue: "desc" },
        include: {
          document: { select: { docNumber: true, title: true } },
          pic: { select: { name: true } },
        },
      });
      return rows.map((row) => ({
        docNumber: row.document.docNumber,
        title: row.document.title,
        bucket: BUCKET_LABELS[row.bucket] ?? row.bucket,
        value: formatRupiah(row.exposureValue),
        followUp: FOLLOW_UP_LABELS[row.followUpStatus] ?? row.followUpStatus,
        pic: row.pic?.name ?? "-",
      }));
    },
  },

  audit: {
    key: "audit",
    title: "Laporan Audit Log",
    description: "500 aktivitas audit terakhir (khusus Admin Kearsipan).",
    adminOnly: true,
    columns: [
      { key: "time", label: "Waktu", weight: 1 },
      { key: "action", label: "Aksi", weight: 1 },
      { key: "actor", label: "Pelaku", weight: 1.1 },
      { key: "description", label: "Deskripsi", weight: 3 },
      { key: "entity", label: "Entitas", weight: 0.8 },
    ],
    load: async () => {
      const rows = await prisma.auditLog.findMany({
        orderBy: { id: "desc" },
        take: 500,
        include: { actor: { select: { name: true } } },
      });
      return rows.map((row) => ({
        time: formatDateTime(row.createdAt),
        action: row.action,
        actor: row.actor?.name ?? row.actorLabel ?? "Sistem",
        description: row.description ?? "-",
        entity: row.entityType ?? "-",
      }));
    },
  },
};

export function isReportKey(value: string): value is ReportKey {
  return (REPORT_KEYS as readonly string[]).includes(value);
}

export async function loadReport(
  key: ReportKey,
  viewer?: ReportViewer,
): Promise<ReportRow[]> {
  return REPORTS[key].load(viewer);
}

/** CSV ramah Excel Indonesia: BOM UTF-8 + pemisah titik koma. */
export function buildReportCsv(definition: ReportDefinition, rows: ReportRow[]): string {
  const escape = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const lines = [
    definition.columns.map((column) => escape(column.label)).join(";"),
    ...rows.map((row) => definition.columns.map((column) => escape(row[column.key] ?? "")).join(";")),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/** Karakter di luar WinAnsi membuat pdf-lib gagal; normalisasi ke ASCII aman. */
function toWinAnsi(value: string): string {
  const map: Record<string, string> = {
    "›": ">",
    "·": "-",
    "→": "->",
    "←": "<-",
    "≤": "<=",
    "≥": ">=",
    "–": "-",
    "—": "-",
    "“": '"',
    "”": '"',
    "‘": "'",
    "’": "'",
    "•": "*",
    "…": "...",
    "×": "x",
    "Rp": "Rp",
  };
  return Array.from(value)
    .map((char) => {
      if (map[char]) return map[char];
      const code = char.codePointAt(0) ?? 0;
      return code <= 255 ? char : "?";
    })
    .join("");
}

const PAGE_WIDTH = 842;
const PAGE_HEIGHT = 595;
const MARGIN = 40;
const FONT_SIZE = 7.5;
const ROW_HEIGHT = 13;

export async function buildReportPdf(
  definition: ReportDefinition,
  rows: ReportRow[],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const available = PAGE_WIDTH - MARGIN * 2;
  const weights = definition.columns.map((column) => column.weight ?? 1);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const widths = weights.map((weight) => (weight / totalWeight) * available);

  const truncate = (text: string, maxWidth: number, isBold = false): string => {
    const safe = toWinAnsi(text);
    const usedFont = isBold ? bold : font;
    if (usedFont.widthOfTextAtSize(safe, FONT_SIZE) <= maxWidth) return safe;
    let result = safe;
    while (result.length > 1 && usedFont.widthOfTextAtSize(`${result}...`, FONT_SIZE) > maxWidth) {
      result = result.slice(0, -1);
    }
    return `${result}...`;
  };

  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  page.drawText(toWinAnsi(`SIER-Vault - ${definition.title}`), {
    x: MARGIN,
    y,
    size: 14,
    font: bold,
    color: rgb(0.04, 0.12, 0.27),
  });
  y -= 16;
  page.drawText(
    toWinAnsi(
      `Dibuat ${formatDateTime(new Date())} - ${rows.length} baris - data ilustrasi (bukan data perusahaan nyata)`,
    ),
    { x: MARGIN, y, size: 8, font, color: rgb(0.4, 0.45, 0.5) },
  );
  y -= 18;

  const drawHeader = () => {
    let x = MARGIN;
    for (let index = 0; index < definition.columns.length; index += 1) {
      const column = definition.columns[index];
      page.drawText(truncate(column.label, widths[index] - 4, true), {
        x,
        y,
        size: FONT_SIZE,
        font: bold,
        color: rgb(0.04, 0.12, 0.27),
      });
      x += widths[index];
    }
    y -= 4;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.7,
      color: rgb(0.7, 0.75, 0.8),
    });
    y -= ROW_HEIGHT;
  };

  drawHeader();

  for (const row of rows) {
    if (y < MARGIN + 20) {
      page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
      drawHeader();
    }
    let x = MARGIN;
    for (let index = 0; index < definition.columns.length; index += 1) {
      const column = definition.columns[index];
      page.drawText(truncate(row[column.key] ?? "", widths[index] - 4), {
        x,
        y,
        size: FONT_SIZE,
        font,
        color: rgb(0.1, 0.13, 0.18),
      });
      x += widths[index];
    }
    y -= ROW_HEIGHT;
  }

  if (rows.length === 0) {
    page.drawText("Tidak ada data untuk filter ini.", {
      x: MARGIN,
      y,
      size: 9,
      font,
      color: rgb(0.4, 0.45, 0.5),
    });
  }

  const pages = pdf.getPages();
  pages.forEach((current, index) => {
    current.drawText(`Halaman ${index + 1} dari ${pages.length}`, {
      x: PAGE_WIDTH - MARGIN - 90,
      y: 20,
      size: 7.5,
      font,
      color: rgb(0.5, 0.55, 0.6),
    });
    current.drawText("SIER-Vault - dokumen digital bukan pengganti arsip fisik asli", {
      x: MARGIN,
      y: 20,
      size: 7.5,
      font,
      color: rgb(0.5, 0.55, 0.6),
    });
  });

  return pdf.save();
}
