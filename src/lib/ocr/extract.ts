/**
 * Ekstraksi metadata dari teks OCR — murni TypeScript, aman dijalankan di
 * browser maupun server.
 *
 * Pendekatan: regex heuristik untuk format dokumen Indonesia. Hasil SELALU
 * berupa saran dengan confidence score; pengguna wajib memverifikasi dan
 * boleh mengoreksi manual. OCR tidak pernah dianggap 100% akurat.
 */

export type ExtractedField<T> = {
  value: T | null;
  confidence: number;
  note?: string;
};

export type DocumentExtraction = {
  docNumber: ExtractedField<string>;
  title: ExtractedField<string>;
  categoryCode: ExtractedField<string>;
  company: ExtractedField<string>;
  validUntil: ExtractedField<string>;
  contractValue: ExtractedField<number>;
};

const MONTHS: Record<string, number> = {
  januari: 1,
  februari: 2,
  maret: 3,
  april: 4,
  mei: 5,
  juni: 6,
  juli: 7,
  agustus: 8,
  september: 9,
  oktober: 10,
  november: 11,
  desember: 12,
};

const MONTH_PATTERN =
  "(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)";

const EXPIRY_KEYWORDS = /(berlaku|berakhir|jatuh\s*tempo|kedaluwarsa|kadaluarsa|hingga|sampai)/i;

function normalize(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u00a0\u200b]/g, " ")
    .replace(/[ \t]+/g, " ");
}

function isoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

type DateHit = { value: string; index: number };

function findDates(text: string): DateHit[] {
  const hits: DateHit[] = [];

  const numeric = /\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})\b/g;
  let match: RegExpExecArray | null;
  while ((match = numeric.exec(text)) !== null) {
    const [raw, d, m, y] = match;
    // Prioritaskan dd/mm/yyyy (format Indonesia).
    let parsed = isoDate(Number(y), Number(m), Number(d));
    if (!parsed && Number(d) > 12) parsed = isoDate(Number(y), Number(m), Number(d));
    if (!parsed) parsed = isoDate(Number(y), Number(m), Number(d));
    if (parsed) hits.push({ value: parsed, index: match.index });
    void raw;
  }

  const named = new RegExp(`\\b(\\d{1,2})\\s+${MONTH_PATTERN}\\s+(\\d{4})\\b`, "gi");
  while ((match = named.exec(text)) !== null) {
    const day = Number(match[1]);
    const month = MONTHS[match[2].toLowerCase()];
    const year = Number(match[3]);
    const parsed = isoDate(year, month, day);
    if (parsed) hits.push({ value: parsed, index: match.index });
  }

  return hits.sort((a, b) => a.index - b.index);
}

function adjustConfidence(patternScore: number, ocrConfidence: number): number {
  const normalized = Math.max(0, Math.min(100, ocrConfidence || 0)) / 100;
  return Math.round(Math.max(5, Math.min(98, patternScore * (0.55 + 0.45 * normalized))));
}

function extractDocNumber(text: string, ocrConfidence: number): ExtractedField<string> {
  const labelled =
    /\b(?:no(?:mor)?\.?|nomor\s+dokumen)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9./\-]{2,40})/i.exec(text);
  if (labelled) {
    return {
      value: labelled[1].replace(/[.,;:]+$/, "").toUpperCase(),
      confidence: adjustConfidence(94, ocrConfidence),
      note: "Ditemukan setelah kata kunci nomor",
    };
  }

  const structured = /\b([A-Z]{2,6}\/\d{2,4}\/\d{1,6}(?:\/[A-Z0-9\-]+)?)\b/.exec(text);
  if (structured) {
    return {
      value: structured[1].toUpperCase(),
      confidence: adjustConfidence(84, ocrConfidence),
      note: "Mengikuti pola kode/nomor/tahun",
    };
  }

  return { value: null, confidence: 0, note: "Nomor dokumen tidak terdeteksi" };
}

function extractTitle(text: string, ocrConfidence: number): ExtractedField<string> {
  const keyword = /(perjanjian|kontrak|kesepakatan|sertifikat|izin|surat|akta|sop|berita acara)/i;
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length >= 8 && line.length <= 140 && /[A-Za-z]/.test(line));

  const candidate = lines.find((line) => keyword.test(line));
  if (candidate) {
    return {
      value: candidate.replace(/\s{2,}/g, " "),
      confidence: adjustConfidence(72, ocrConfidence),
      note: "Baris judul mengandung kata kunci dokumen",
    };
  }

  const first = lines[0];
  if (first) {
    return {
      value: first.replace(/\s{2,}/g, " "),
      confidence: adjustConfidence(45, ocrConfidence),
      note: "Diambil dari baris pertama — periksa kembali",
    };
  }

  return { value: null, confidence: 0 };
}

function extractCategory(text: string, ocrConfidence: number): ExtractedField<string> {
  const upper = text.toUpperCase();
  const rules: { code: string; score: number; pattern: RegExp }[] = [
    { code: "KONTRAK", score: 90, pattern: /\b(PERJANJIAN|KONTRAK|KESEPAKATAN|ADDENDUM)\b/ },
    { code: "SERTIFIKAT_TANAH", score: 92, pattern: /\b(SERTIFIKAT|HGB|HAK\s+GUNA\s+BANGUNAN|TANAH)\b/ },
    { code: "IZIN", score: 88, pattern: /\b(IZIN|PERIZINAN|SIUP|TDP|NIB|LINGKUNGAN)\b/ },
    { code: "DOKUMEN_LEGAL", score: 80, pattern: /\b(AKTA|LEGALITAS|KUA?ASA|DOMISILI)\b/ },
    { code: "SOP", score: 86, pattern: /\b(SOP|STANDAR\s+OPERASIONAL|PROSEDUR)\b/ },
    { code: "TEKNIK", score: 78, pattern: /\b(TEKNIK|GAMBAR\s+KERJA|SPESIFIKASI|BOILER|DRAINASE)\b/ },
    { code: "OPERASIONAL", score: 74, pattern: /\b(LAPORAN\s+OPERASIONAL|BERITA\s+ACARA|PEMELIHARAAN)\b/ },
  ];

  for (const rule of rules) {
    if (rule.pattern.test(upper)) {
      return {
        value: rule.code,
        confidence: adjustConfidence(rule.score, ocrConfidence),
        note: "Ditebak dari kata kunci isi dokumen",
      };
    }
  }

  return { value: null, confidence: 0, note: "Kategori tidak dapat ditebak" };
}

function extractCompany(text: string, ocrConfidence: number): ExtractedField<string> {
  const pattern =
    /\bPT\.?\s+[A-Z][A-Za-z0-9&.'\-]*(?:\s+[A-Z][A-Za-z0-9&.'\-]*){0,6}/g;
  const found = text.match(pattern) ?? [];
  if (found.length === 0) return { value: null, confidence: 0 };

  const longest = found
    .map((value) => value.replace(/\s{2,}/g, " ").trim())
    .sort((a, b) => b.length - a.length)[0];

  return {
    value: longest.slice(0, 120),
    confidence: adjustConfidence(78, ocrConfidence),
    note: "Nama badan hukum berawalan PT",
  };
}

function extractValidUntil(
  text: string,
  dates: DateHit[],
  ocrConfidence: number,
): ExtractedField<string> {
  if (dates.length === 0) {
    return { value: null, confidence: 0, note: "Tidak ada tanggal terbaca" };
  }

  const keyword = EXPIRY_KEYWORDS.exec(text);
  if (keyword) {
    const after = dates.filter((hit) => hit.index >= keyword.index);
    if (after.length > 0) {
      const closest = after[0];
      return {
        value: closest.value,
        confidence: adjustConfidence(82, ocrConfidence),
        note: `Tanggal setelah kata "${keyword[0]}"`,
      };
    }
  }

  const latest = [...dates].sort((a, b) => (a.value < b.value ? 1 : -1))[0];
  return {
    value: latest.value,
    confidence: adjustConfidence(48, ocrConfidence),
    note: "Diambil tanggal terakhir — periksa apakah benar tanggal berlaku",
  };
}

function extractValue(text: string, ocrConfidence: number): ExtractedField<number> {
  const pattern = /\bRp\.?\s*([\d][\d.,]{2,})\s*(miliar|milyar|juta|triliun|ribu|rb)?/gi;
  let best: { amount: number; score: number } | null = null;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const rawNumber = match[1].replace(/\./g, "").replace(/,(\d{1,2})$/, ".$1");
    let amount = Number(rawNumber);
    if (!Number.isFinite(amount)) continue;

    const suffix = (match[2] ?? "").toLowerCase();
    if (suffix === "miliar" || suffix === "milyar") amount *= 1_000_000_000;
    else if (suffix === "juta") amount *= 1_000_000;
    else if (suffix === "triliun") amount *= 1_000_000_000_000;
    else if (suffix === "ribu" || suffix === "rb") amount *= 1_000;

    if (amount < 1000) continue;

    const score = suffix ? 88 : 76;
    if (!best || amount > best.amount) best = { amount, score };
  }

  if (!best) {
    return { value: null, confidence: 0, note: "Nilai Rupiah tidak terdeteksi" };
  }

  return {
    value: Math.round(best.amount),
    confidence: adjustConfidence(best.score, ocrConfidence),
    note: "Nilai Rupiah terbesar yang terbaca",
  };
}

export function extractMetadata(text: string, ocrConfidence: number): DocumentExtraction {
  const normalized = normalize(text);
  const dates = findDates(normalized);

  return {
    docNumber: extractDocNumber(normalized, ocrConfidence),
    title: extractTitle(normalized, ocrConfidence),
    categoryCode: extractCategory(normalized, ocrConfidence),
    company: extractCompany(normalized, ocrConfidence),
    validUntil: extractValidUntil(normalized, dates, ocrConfidence),
    contractValue: extractValue(normalized, ocrConfidence),
  };
}

/** Ringkasan untuk disimpan ke document_metadata (hanya field yang yakin). */
export type ExtractedMetadata = {
  key: string;
  value: string;
  confidence: number;
};

export function extractionToMetadata(extraction: DocumentExtraction): ExtractedMetadata[] {
  const rows: ExtractedMetadata[] = [];

  if (extraction.docNumber.value) {
    rows.push({
      key: "ocr_nomor_dokumen",
      value: extraction.docNumber.value,
      confidence: extraction.docNumber.confidence,
    });
  }
  if (extraction.company.value) {
    rows.push({
      key: "ocr_nama_perusahaan",
      value: extraction.company.value,
      confidence: extraction.company.confidence,
    });
  }
  if (extraction.validUntil.value) {
    rows.push({
      key: "ocr_tanggal_kedaluwarsa",
      value: extraction.validUntil.value,
      confidence: extraction.validUntil.confidence,
    });
  }
  if (extraction.contractValue.value) {
    rows.push({
      key: "ocr_nilai_kontrak",
      value: String(extraction.contractValue.value),
      confidence: extraction.contractValue.confidence,
    });
  }
  if (extraction.title.value) {
    rows.push({
      key: "ocr_judul",
      value: extraction.title.value,
      confidence: extraction.title.confidence,
    });
  }

  return rows;
}
