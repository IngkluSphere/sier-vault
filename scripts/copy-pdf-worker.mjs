/**
 * Menyalin PDF.js worker ke /public agar bisa dimuat browser tanpa
 * konfigurasi bundler khusus. Dijalankan otomatis setelah `npm install`.
 *
 * Jika file sumber tidak ditemukan (mis. pdfjs-dist belum terpasang),
 * skrip tidak menggagalkan instalasi.
 */

import { copyFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
const targetDir = path.join(root, "public");
const target = path.join(targetDir, "pdf.worker.min.mjs");

if (!existsSync(source)) {
  console.warn("[copy-pdf-worker] pdfjs-dist belum terpasang, worker dilewati.");
  process.exit(0);
}

await mkdir(targetDir, { recursive: true });
await copyFile(source, target);
console.log("[copy-pdf-worker] public/pdf.worker.min.mjs diperbarui.");
