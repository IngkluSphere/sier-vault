"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, ScanText, UploadCloud, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  runBrowserOcr,
  type OcrProgress,
  type OcrResult,
} from "@/lib/ocr/browser-ocr";

const ACCEPTED = ["application/pdf", "image/jpeg", "image/png"];
const MAX_BYTES = 15 * 1024 * 1024;

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function VersionUploadForm({
  documentId,
  currentVersionNo,
}: {
  documentId: string;
  currentVersionNo: number;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  async function runOcr(next: File) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setOcrRunning(true);
    setOcrResult(null);
    setOcrError(null);
    setOcrProgress(null);

    try {
      const result = await runBrowserOcr(next, setOcrProgress, controller.signal);
      setOcrResult(result);
    } catch (ocrFailure) {
      if (controller.signal.aborted) return;
      setOcrError(
        ocrFailure instanceof Error
          ? ocrFailure.message
          : "OCR gagal dijalankan. Versi tetap bisa diunggah tanpa teks OCR.",
      );
    } finally {
      setOcrRunning(false);
      abortRef.current = null;
    }
  }

  function pick(next: File | null | undefined) {
    if (!next) return;
    if (!ACCEPTED.includes(next.type)) {
      setError("Format berkas harus PDF, JPG, atau PNG.");
      return;
    }
    if (next.size === 0) {
      setError("Berkas kosong.");
      return;
    }
    if (next.size > MAX_BYTES) {
      setError(`Ukuran ${formatSize(next.size)} melebihi batas 15 MB.`);
      return;
    }
    setError(null);
    setFile(next);
    void runOcr(next);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Pilih berkas versi baru terlebih dahulu.");
      return;
    }
    setSubmitting(true);
    setError(null);

    const formData = new FormData(event.currentTarget);
    formData.set("file", file);
    formData.set("ocrText", ocrResult?.text ?? "");
    formData.set("ocrConfidence", ocrResult ? String(ocrResult.confidence) : "");

    try {
      const response = await fetch(`/api/documents/${documentId}/versions`, {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        versionNo?: number;
      };
      if (!response.ok) {
        setError(payload.error ?? "Versi baru gagal disimpan.");
        return;
      }
      router.push(`/documents/${documentId}?versionAdded=${payload.versionNo ?? ""}`);
      router.refresh();
    } catch {
      setError("Tidak dapat menghubungi server. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error ? (
        <Alert tone="danger" title="Versi gagal diunggah">
          {error}
        </Alert>
      ) : null}

      <div
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          pick(event.dataTransfer.files?.[0]);
        }}
        className="rounded-xl border-2 border-dashed border-line bg-canvas/60 px-6 py-8 text-center"
      >
        <span className="mx-auto grid size-11 place-items-center rounded-xl bg-white text-accent-blue shadow-sm ring-1 ring-line">
          <UploadCloud className="size-5" />
        </span>
        <p className="mt-2 text-[13.5px] font-semibold text-navy-900">
          Tarik & letakkan berkas versi baru
        </p>
        <p className="mt-1 text-[11.5px] text-muted">PDF, JPG, atau PNG · maks. 15 MB</p>
        <div className="mt-3">
          <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
            <FileUp /> Pilih berkas
          </Button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          className="sr-only"
          onChange={(event) => pick(event.target.files?.[0])}
        />
      </div>

      {file ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface p-3 text-[12px]">
          <span className="min-w-0 truncate font-medium text-navy-900">{file.name}</span>
          <span className="shrink-0 text-[11px] text-muted">{formatSize(file.size)}</span>
          <button
            type="button"
            onClick={() => setFile(null)}
            className="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-navy-50"
            aria-label="Hapus berkas terpilih"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {ocrRunning ? (
        <div className="rounded-lg border border-line bg-canvas/60 p-3">
          <div className="flex items-center justify-between text-[11.5px] text-muted">
            <span className="flex items-center gap-1.5">
              <ScanText className="size-3.5 text-accent-blue" />
              {ocrProgress?.message ?? "Menyiapkan OCR…"}
            </span>
            <span className="tabular">{ocrProgress?.percent ?? 0}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-navy-50">
            <div
              className="h-full rounded-full bg-accent-blue transition-[width] duration-300"
              style={{ width: `${ocrProgress?.percent ?? 3}%` }}
            />
          </div>
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="mt-2 text-[11px] font-medium text-navy-800 underline-offset-2 hover:underline"
          >
            Lewati OCR
          </button>
        </div>
      ) : ocrResult ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[11.5px] text-emerald-800">
          OCR selesai - confidence {ocrResult.confidence}% ({ocrResult.pageCount} halaman). Teks
          ikut disimpan sebagai saran pencarian.
        </p>
      ) : ocrError ? (
        <Alert tone="warning" title="OCR tidak selesai">
          {ocrError}
        </Alert>
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="changeNote">Catatan perubahan</Label>
        <Textarea
          id="changeNote"
          name="changeNote"
          maxLength={2000}
          placeholder="mis. Revisi pasal 4 dan lampiran biaya"
        />
      </div>

      <div className="rounded-lg border border-line bg-canvas/60 p-3 text-[11.5px] leading-relaxed text-muted">
        Versi baru menjadi versi aktif (v{currentVersionNo + 1}). Versi lama <b>tidak</b> ditimpa dan
        tetap dapat dibuka dari riwayat versi.
      </div>

      <Button type="submit" disabled={submitting || !file} className="w-full sm:w-auto">
        {submitting ? <Loader2 className="animate-spin" /> : <UploadCloud />}
        {submitting ? "Mengunggah…" : "Simpan versi baru"}
      </Button>
    </form>
  );
}
