import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { sha256 } from "@/lib/security/hash";

/**
 * Abstraksi penyimpanan file lokal.
 *
 * File dokumen TIDAK pernah disimpan di database. Database hanya menyimpan
 * path relatif terhadap STORAGE_ROOT, ukuran, dan checksum SHA-256.
 * Untuk produksi, modul ini bisa diganti adapter S3/MinIO dengan interface sama.
 */

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

export const ALLOWED_MIME_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
};

export function storageRoot(): string {
  const configured = process.env.STORAGE_ROOT ?? "./storage";
  return path.resolve(process.cwd(), configured);
}

function sanitizeSegment(value: string): string {
  return (
    value
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "dokumen"
  );
}

/** Memastikan path relatif tidak keluar dari STORAGE_ROOT (anti path traversal). */
export function resolveStoragePath(relativePath: string): string {
  const root = storageRoot();
  const resolved = path.resolve(root, relativePath);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error("Path file di luar direktori penyimpanan.");
  }
  return resolved;
}

/**
 * Validasi isi file berdasarkan magic bytes, bukan hanya Content-Type
 * yang dikirim browser (mudah dipalsukan).
 */
export function detectMimeType(buffer: Buffer): string | null {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
    return "application/pdf";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  return null;
}

export type SavedFile = {
  filePath: string;
  sizeBytes: number;
  checksum: string;
  extension: string;
};

export function describeRelativePath(docNumber: string, versionNo: number, mimeType: string): string {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const extension = ALLOWED_MIME_TYPES[mimeType] ?? "bin";
  const base = sanitizeSegment(docNumber);
  return path.posix.join(
    "documents",
    year,
    month,
    `${base}-${randomUUID().slice(0, 8)}-v${versionNo}.${extension}`,
  );
}

export async function saveDocumentFile(input: {
  data: Buffer;
  mimeType: string;
  docNumber: string;
  versionNo: number;
}): Promise<SavedFile> {
  const relativePath = describeRelativePath(input.docNumber, input.versionNo, input.mimeType);
  const absolutePath = resolveStoragePath(relativePath);

  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, input.data);

  return {
    filePath: relativePath,
    sizeBytes: input.data.byteLength,
    checksum: sha256(input.data),
    extension: ALLOWED_MIME_TYPES[input.mimeType] ?? "bin",
  };
}

export async function readStoredFile(relativePath: string): Promise<Buffer> {
  return readFile(resolveStoragePath(relativePath));
}

/** Cek berkas ada (dipakai deduplikasi checksum). */
export async function storedFileExists(relativePath: string): Promise<boolean> {
  const { stat } = await import("node:fs/promises");
  try {
    const info = await stat(resolveStoragePath(relativePath));
    return info.isFile();
  } catch {
    return false;
  }
}

/** Hapus file fisik (dipakai jika penyimpanan metadata gagal). */
export async function deleteStoredFile(relativePath: string): Promise<void> {
  const { unlink } = await import("node:fs/promises");
  try {
    await unlink(resolveStoragePath(relativePath));
  } catch {
    // Abaikan: file mungkin sudah tidak ada.
  }
}
