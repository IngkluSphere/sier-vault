"use client";

/**
 * OCR di sisi browser:
 * - PDF dirender menjadi gambar per halaman memakai PDF.js.
 * - Gambar/PDF halaman di-OCR memakai Tesseract.js (WebAssembly, berjalan lokal).
 *
 * Tidak ada file yang dikirim ke layanan OCR pihak ketiga. Tesseract
 * mengunduh data bahasa (ind+eng) dari CDN pada pemakaian pertama, sehingga
 * proses pertama memerlukan koneksi internet.
 */

export type OcrPhase = "merender" | "ocr" | "selesai";

export type OcrProgress = {
  phase: OcrPhase;
  page: number;
  totalPages: number;
  percent: number;
  message: string;
};

export type OcrPageResult = {
  page: number;
  text: string;
  confidence: number;
};

export type OcrResult = {
  pages: OcrPageResult[];
  text: string;
  confidence: number;
  pageCount: number;
  truncated: boolean;
};

export const MAX_OCR_PAGES = 10;

type ProgressHandler = (progress: OcrProgress) => void;

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Gagal membaca file gambar."));
    reader.readAsDataURL(file);
  });
}

async function renderPdfPages(
  file: File,
  onProgress: ProgressHandler,
): Promise<{ images: string[]; truncated: boolean }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const total = pdf.numPages;
  const usable = Math.min(total, MAX_OCR_PAGES);
  const images: string[] = [];

  for (let pageNumber = 1; pageNumber <= usable; pageNumber += 1) {
    onProgress({
      phase: "merender",
      page: pageNumber,
      totalPages: usable,
      percent: Math.round(((pageNumber - 1) / usable) * 12),
      message: `Merender halaman ${pageNumber} dari ${usable}…`,
    });

    const page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 1500;
    const scale = Math.min(2.2, Math.max(1, targetWidth / baseViewport.width));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas tidak tersedia di browser ini.");

    await page.render({ canvasContext: context, viewport, canvas }).promise;
    images.push(canvas.toDataURL("image/jpeg", 0.92));
    page.cleanup();
  }

  await loadingTask.destroy();
  return { images, truncated: total > usable };
}

export async function runBrowserOcr(
  file: File,
  onProgress?: ProgressHandler,
  signal?: AbortSignal,
): Promise<OcrResult> {
  const report = onProgress ?? (() => {});
  const isPdf = file.type === "application/pdf";

  const { images, truncated } = isPdf
    ? await renderPdfPages(file, report)
    : { images: [await fileToDataUrl(file)], truncated: false };

  const totalPages = images.length;
  const pages: OcrPageResult[] = [];

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["ind", "eng"], 1, {
    logger: (message: { status: string; progress: number }) => {
      if (message.status !== "recognizing text") return;
      const currentPage = pages.length + 1;
      const within = Math.round((message.progress || 0) * 100);
      report({
        phase: "ocr",
        page: currentPage,
        totalPages,
        percent: Math.min(97, 12 + Math.round(((currentPage - 1 + within / 100) / totalPages) * 85)),
        message: `Membaca teks halaman ${currentPage} dari ${totalPages}…`,
      });
    },
  });

  try {
    for (let index = 0; index < images.length; index += 1) {
      if (signal?.aborted) throw new Error("Proses OCR dibatalkan.");
      report({
        phase: "ocr",
        page: index + 1,
        totalPages,
        percent: 12 + Math.round((index / totalPages) * 85),
        message: `Membaca teks halaman ${index + 1} dari ${totalPages}…`,
      });

      const result = await worker.recognize(images[index]);
      pages.push({
        page: index + 1,
        text: result.data.text.trim(),
        confidence: Math.round(result.data.confidence || 0),
      });
    }
  } finally {
    await worker.terminate();
  }

  const text = pages
    .map((page) => (totalPages > 1 ? `--- Halaman ${page.page} ---\n${page.text}` : page.text))
    .join("\n\n");

  const confidence =
    pages.length === 0
      ? 0
      : Math.round(pages.reduce((total, page) => total + page.confidence, 0) / pages.length);

  report({
    phase: "selesai",
    page: totalPages,
    totalPages,
    percent: 100,
    message: "OCR selesai. Periksa dan koreksi hasil sebelum menyimpan.",
  });

  return { pages, text, confidence, pageCount: totalPages, truncated };
}
