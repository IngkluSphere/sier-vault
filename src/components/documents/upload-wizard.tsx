"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  ScanText,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import type { ConfidentialityLevel, RoleCode } from "@/lib/auth/roles";
import { CONFIDENTIALITY_LABELS } from "@/lib/auth/roles";
import { extractMetadata, extractionToMetadata, type ExtractedMetadata } from "@/lib/ocr/extract";
import {
  MAX_OCR_PAGES,
  runBrowserOcr,
  type OcrProgress,
  type OcrResult,
} from "@/lib/ocr/browser-ocr";
import { cn } from "@/lib/utils/cn";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type CategoryOption = {
  id: string;
  code: string;
  name: string;
  requiresExpiry: boolean;
  requiresValue: boolean;
};

type DivisionOption = { id: string; name: string };
type PicOption = { id: string; name: string; divisionName: string | null };

export type UploadWizardProps = {
  categories: CategoryOption[];
  divisions: DivisionOption[];
  picUsers: PicOption[];
  role: RoleCode;
  defaultDivisionId: string;
  confidentialityOptions: ConfidentialityLevel[];
  maxBytes: number;
};

const ACCEPTED_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const ACCEPTED_LABEL = "PDF, JPG, atau PNG";

type Step = "pilih" | "ocr" | "review";

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function toInputDate(value: string | null): string {
  return value ?? "";
}

/** Unggah dengan progress byte (fetch tidak menyediakan progress upload). */
function uploadWithProgress(
  formData: FormData,
  onProgress: (percent: number) => void,
): Promise<{ ok: boolean; payload: { error?: string; documentId?: string } }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents/upload");
    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    xhr.addEventListener("load", () => {
      let payload: { error?: string; documentId?: string } = {};
      try {
        payload = JSON.parse(xhr.responseText) as { error?: string; documentId?: string };
      } catch {
        payload = {};
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, payload });
    });
    xhr.addEventListener("error", () => reject(new Error("network")));
    xhr.send(formData);
  });
}

export function UploadWizard({
  categories,
  divisions,
  picUsers,
  role,
  defaultDivisionId,
  confidentialityOptions,
  maxBytes,
}: UploadWizardProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("pilih");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [extractedMetadata, setExtractedMetadata] = useState<ExtractedMetadata[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [queue, setQueue] = useState<File[]>([]);
  const [batch, setBatch] = useState<{ index: number; total: number } | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);

  const [docNumber, setDocNumber] = useState("");
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [divisionId, setDivisionId] = useState(defaultDivisionId);
  const [confidentiality, setConfidentiality] = useState<ConfidentialityLevel>(
    confidentialityOptions[0] ?? "INTERNAL",
  );
  const [docDate, setDocDate] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [contractValue, setContractValue] = useState("");
  const [picUserId, setPicUserId] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === categoryId) ?? null,
    [categories, categoryId],
  );

  const isAdmin = role === "ADMIN_KEARSIPAN";

  function resetForFile() {
    abortRef.current?.abort();
    abortRef.current = null;
    setOcrResult(null);
    setOcrError(null);
    setProgress(null);
    setExtractedMetadata([]);
    setServerError(null);
  }

  function applyExtraction(text: string, confidence: number) {
    const extraction = extractMetadata(text, confidence);
    setExtractedMetadata(extractionToMetadata(extraction));

    if (extraction.docNumber.value) setDocNumber(extraction.docNumber.value);
    if (extraction.title.value) setTitle(extraction.title.value);
    if (extraction.validUntil.value) setValidUntil(toInputDate(extraction.validUntil.value));
    if (extraction.contractValue.value) {
      setContractValue(String(extraction.contractValue.value));
    }

    if (extraction.categoryCode.value) {
      const match = categories.find(
        (category) => category.code.toUpperCase() === extraction.categoryCode.value?.toUpperCase(),
      );
      if (match) setCategoryId(match.id);
    }
  }

  async function processFile(nextFile: File) {
    resetForFile();
    setFile(nextFile);
    setStep("ocr");
    setOcrRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await runBrowserOcr(nextFile, setProgress, controller.signal);
      setOcrResult(result);
      applyExtraction(result.text, result.confidence);
      setStep("review");
    } catch (error) {
      if (controller.signal.aborted) return;
      setOcrError(
        error instanceof Error
          ? error.message
          : "OCR gagal dijalankan. Anda tetap dapat mengisi metadata secara manual.",
      );
      setStep("review");
    } finally {
      setOcrRunning(false);
      abortRef.current = null;
    }
  }

  function validateFile(nextFile: File): string | null {
    if (!ACCEPTED_TYPES.includes(nextFile.type)) {
      return `Format berkas harus ${ACCEPTED_LABEL}.`;
    }
    if (nextFile.size === 0) return "Berkas kosong.";
    if (nextFile.size > maxBytes) {
      return `Ukuran berkas ${formatSize(nextFile.size)} melebihi batas ${formatSize(maxBytes)}.`;
    }
    return null;
  }

  function handlePicked(nextFiles: FileList | File[] | null | undefined) {
    const list = nextFiles ? Array.from(nextFiles) : [];
    if (list.length === 0) return;

    const valid: File[] = [];
    const rejected: string[] = [];
    for (const item of list) {
      const error = validateFile(item);
      if (error) rejected.push(`${item.name}: ${error}`);
      else valid.push(item);
    }

    setFileError(rejected.length > 0 ? rejected.slice(0, 3).join(" ") : null);
    if (valid.length === 0) return;

    const [first, ...rest] = valid;
    setQueue(rest);
    setBatch({ index: 1, total: valid.length });
    void processFile(first);
  }

  function clearMetadata() {
    setDocNumber("");
    setTitle("");
    setCategoryId("");
    setValidUntil("");
    setContractValue("");
    setDocDate("");
    setValidFrom("");
    setPicUserId("");
    setNotes("");
  }

  /** Lanjut ke berkas berikutnya dalam antrean, atau kembali ke awal. */
  function advanceQueue() {
    const [next, ...rest] = queue;
    if (!next) {
      setBatch(null);
      return false;
    }
    setQueue(rest);
    setBatch((current) => (current ? { index: current.index + 1, total: current.total } : null));
    clearMetadata();
    void processFile(next);
    return true;
  }

  function skipOcr() {
    abortRef.current?.abort();
    abortRef.current = null;
    setOcrRunning(false);
    setOcrError("OCR dilewati. Metadata diisi manual.");
    setStep("review");
  }

  async function retryOcr() {
    if (!file) return;
    await processFile(file);
  }

  function changeFile() {
    abortRef.current?.abort();
    abortRef.current = null;
    resetForFile();
    setFile(null);
    setStep("pilih");
    setQueue([]);
    setBatch(null);
    clearMetadata();
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setFileError("Berkas dokumen belum dipilih.");
      setStep("pilih");
      return;
    }
    setServerError(null);
    setSubmitting(true);
    setUploadPercent(0);

    const formData = new FormData();
    formData.set("file", file);
    formData.set("docNumber", docNumber);
    formData.set("title", title);
    formData.set("categoryId", categoryId);
    formData.set("divisionId", divisionId);
    formData.set("confidentiality", confidentiality);
    formData.set("docDate", docDate);
    formData.set("validFrom", validFrom);
    formData.set("validUntil", validUntil);
    formData.set("contractValue", contractValue);
    formData.set("picUserId", picUserId);
    formData.set("notes", notes);
    formData.set("ocrText", ocrResult?.text ?? "");
    formData.set("ocrConfidence", ocrResult ? String(ocrResult.confidence) : "");
    formData.set("extractedMetadata", JSON.stringify(extractedMetadata));

    try {
      const result = await uploadWithProgress(formData, setUploadPercent);

      if (!result.ok || !result.payload.documentId) {
        setServerError(result.payload.error ?? "Dokumen gagal disimpan. Coba lagi.");
        return;
      }

      // Masih ada berkas lain? Proses berikutnya; jika habis, buka detail terakhir.
      if (!advanceQueue()) {
        router.push(`/documents/${result.payload.documentId}?created=1`);
        router.refresh();
      }
    } catch {
      setServerError("Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.");
    } finally {
      setSubmitting(false);
      setUploadPercent(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      {batch ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-navy-100 bg-navy-50/60 px-3 py-2 text-[11.5px] text-navy-800">
          <span className="font-medium">
            Berkas {batch.index} dari {batch.total}
          </span>
          {queue.length > 0 ? (
            <span className="text-muted">· {queue.length} berkas menunggu di antrean</span>
          ) : (
            <span className="text-muted">· berkas terakhir</span>
          )}
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px]">
        {[
          { key: "pilih", label: "1. Pilih berkas" },
          { key: "ocr", label: "2. OCR & ekstraksi" },
          { key: "review", label: "3. Verifikasi & simpan" },
        ].map((item) => {
          const active = step === item.key;
          const done =
            (item.key === "pilih" && step !== "pilih") ||
            (item.key === "ocr" && step === "review");
          return (
            <span
              key={item.key}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium",
                active
                  ? "border-navy-200 bg-navy-900 text-white"
                  : done
                    ? "border-emerald-100 bg-emerald-50 text-emerald-700"
                    : "border-line bg-surface text-muted",
              )}
            >
              {done ? <CheckCircle2 className="size-3.5" /> : null}
              {item.label}
            </span>
          );
        })}
      </div>

      {step === "pilih" ? (
        <Card>
          <CardHeader>
            <CardTitle>Unggah berkas dokumen</CardTitle>
            <CardDescription>
              Berkas diproses OCR di browser Anda. Isi dokumen tidak dikirim ke layanan OCR pihak
              ketiga. Maksimal {formatSize(maxBytes)} per berkas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                handlePicked(event.dataTransfer.files);
              }}
              className={cn(
                "rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
                dragging
                  ? "border-accent-blue bg-sky-50/70"
                  : "border-line bg-canvas/60 hover:border-navy-200",
              )}
            >
              <span className="mx-auto grid size-12 place-items-center rounded-xl bg-white text-accent-blue shadow-sm ring-1 ring-line">
                <UploadCloud className="size-6" />
              </span>
              <p className="mt-3 text-[14px] font-semibold text-navy-900">
                Tarik & letakkan berkas di sini
              </p>
              <p className="mt-1 text-[12px] text-muted">
                bisa beberapa berkas sekaligus · {ACCEPTED_LABEL} · maks. {formatSize(maxBytes)} per
                berkas · foto kamera langsung di-OCR
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button variant="outline" onClick={() => inputRef.current?.click()}>
                  <FileText /> Pilih berkas
                </Button>
                <Button variant="outline" onClick={() => cameraRef.current?.click()}>
                  <Camera /> Kamera
                </Button>
              </div>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                className="sr-only"
                multiple
                onChange={(event) => {
                  handlePicked(event.target.files);
                  event.target.value = "";
                }}
              />
              {/* Di ponsel langsung membuka kamera belakang; di desktop membuka pemilih berkas gambar. */}
              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(event) => {
                  handlePicked(event.target.files);
                  event.target.value = "";
                }}
              />
            </div>

            {fileError ? (
              <Alert tone="danger" title="Berkas tidak dapat dipakai">
                {fileError}
              </Alert>
            ) : null}

            <Alert tone="info" title="Batas OCR yang jujur">
              OCR hanya membaca maksimal {MAX_OCR_PAGES} halaman pertama dan dapat salah membaca
              angka, nama, atau tanggal. Semua hasil OCR berupa saran — periksa dan koreksi sebelum
              menyimpan. Pemrosesan pertama mengunduh data bahasa (ind+eng) sehingga memerlukan
              internet.
            </Alert>

            <div className="flex justify-start border-t border-line pt-4">
              <Link href="/documents" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                <ArrowLeft /> Kembali ke daftar
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {step === "ocr" && file ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ScanText className="size-4 text-accent-blue" /> Memproses OCR di browser
            </CardTitle>
            <CardDescription>
              {file.name} · {formatSize(file.size)}. Jangan tutup halaman ini sampai proses selesai.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <div className="flex items-center justify-between text-[12px] text-muted">
                <span>{progress?.message ?? "Menyiapkan mesin OCR…"}</span>
                <span className="tabular">{progress?.percent ?? 0}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-navy-50">
                <div
                  className="h-full rounded-full bg-accent-blue transition-[width] duration-300"
                  style={{ width: `${progress?.percent ?? 3}%` }}
                />
              </div>
              {progress ? (
                <p className="mt-2 text-[11px] text-slate-400">
                  Halaman {progress.page} dari {progress.totalPages}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={skipOcr} disabled={!ocrRunning}>
                Lewati OCR, isi manual
              </Button>
              <Button variant="ghost" onClick={changeFile} disabled={ocrRunning}>
                <X /> Batalkan
              </Button>
            </div>

            <p className="rounded-lg border border-line bg-canvas/70 p-3 text-[11.5px] leading-relaxed text-muted">
              Tesseract.js berjalan lokal memakai WebAssembly. Halaman PDF dirender menjadi gambar
              terlebih dahulu, lalu teks dibaca per halaman.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {step === "review" && file ? (
        <form onSubmit={handleSubmit} className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {ocrError ? (
              <Alert tone="warning" title="OCR tidak selesai">
                {ocrError}
              </Alert>
            ) : null}
            {serverError ? (
              <Alert tone="danger" title="Dokumen gagal disimpan">
                {serverError}
              </Alert>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle>Verifikasi metadata</CardTitle>
                <CardDescription>
                  Periksa setiap nilai. Field bertanda * wajib diisi. Hasil OCR dapat dikoreksi
                  manual.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-1">
                  <Label htmlFor="docNumber">Nomor dokumen *</Label>
                  <Input
                    id="docNumber"
                    value={docNumber}
                    onChange={(event) => setDocNumber(event.target.value)}
                    placeholder="mis. HUK/001/KONTRAK/2026"
                    required
                    minLength={3}
                    maxLength={120}
                  />
                  <p className="text-[10.5px] text-muted">Huruf, angka, dan . / _ -</p>
                </div>

                <div className="space-y-1.5 sm:col-span-1">
                  <Label htmlFor="title">Nama dokumen *</Label>
                  <Input
                    id="title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Judul lengkap dokumen"
                    required
                    minLength={3}
                    maxLength={255}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="categoryId">Kategori *</Label>
                  <Select
                    id="categoryId"
                    value={categoryId}
                    onChange={(event) => setCategoryId(event.target.value)}
                    required
                  >
                    <option value="">Pilih kategori…</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                  {selectedCategory?.requiresExpiry || selectedCategory?.requiresValue ? (
                    <p className="text-[10.5px] text-amber-700">
                      Kategori ini mewajibkan{" "}
                      {[selectedCategory.requiresExpiry ? "tanggal kedaluwarsa" : null, selectedCategory.requiresValue ? "nilai kontrak" : null]
                        .filter(Boolean)
                        .join(" dan ")}
                      .
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confidentiality">Kerahasiaan *</Label>
                  <Select
                    id="confidentiality"
                    value={confidentiality}
                    onChange={(event) =>
                      setConfidentiality(event.target.value as ConfidentialityLevel)
                    }
                    required
                  >
                    {confidentialityOptions.map((level) => (
                      <option key={level} value={level}>
                        {CONFIDENTIALITY_LABELS[level]}
                      </option>
                    ))}
                  </Select>
                  <p className="text-[10.5px] text-muted">
                    {role === "STAF_UMUM"
                      ? "Staf Umum hanya dapat memilih Publik atau Internal."
                      : "Rahasia membatasi akses berkas ke divisi pemilik dan Admin Kearsipan."}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="divisionId">Divisi pemilik *</Label>
                  <Select
                    id="divisionId"
                    value={divisionId}
                    onChange={(event) => setDivisionId(event.target.value)}
                    disabled={!isAdmin}
                    required
                  >
                    <option value="">Pilih divisi…</option>
                    {divisions.map((division) => (
                      <option key={division.id} value={division.id}>
                        {division.name}
                      </option>
                    ))}
                  </Select>
                  {!isAdmin ? (
                    <p className="text-[10.5px] text-muted">
                      Dikunci sesuai divisi akun Anda.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="picUserId">PIC dokumen</Label>
                  <Select
                    id="picUserId"
                    value={picUserId}
                    onChange={(event) => setPicUserId(event.target.value)}
                  >
                    <option value="">Tanpa PIC</option>
                    {picUsers.map((pic) => (
                      <option key={pic.id} value={pic.id}>
                        {pic.name}
                        {pic.divisionName ? ` — ${pic.divisionName}` : ""}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="docDate">Tanggal dokumen</Label>
                  <Input
                    id="docDate"
                    type="date"
                    value={docDate}
                    onChange={(event) => setDocDate(event.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="validFrom">Berlaku sejak</Label>
                  <Input
                    id="validFrom"
                    type="date"
                    value={validFrom}
                    onChange={(event) => setValidFrom(event.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="validUntil">
                    Berlaku sampai {selectedCategory?.requiresExpiry ? "*" : ""}
                  </Label>
                  <Input
                    id="validUntil"
                    type="date"
                    value={validUntil}
                    onChange={(event) => setValidUntil(event.target.value)}
                    required={Boolean(selectedCategory?.requiresExpiry)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="contractValue">
                    Nilai kontrak (Rp) {selectedCategory?.requiresValue ? "*" : ""}
                  </Label>
                  <Input
                    id="contractValue"
                    inputMode="decimal"
                    value={contractValue}
                    onChange={(event) => setContractValue(event.target.value)}
                    placeholder="mis. 4500000000"
                    required={Boolean(selectedCategory?.requiresValue)}
                  />
                  <p className="text-[10.5px] text-muted">
                    Angka saja tanpa titik ribuan. Boleh desimal dengan titik (mis. 1250000.50).
                  </p>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="notes">Catatan internal</Label>
                  <Textarea
                    id="notes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Keterangan tambahan, lokasi arsip fisik, atau hal yang perlu diperiksa…"
                    maxLength={2000}
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card className="lg:sticky lg:top-20">
              <CardHeader>
                <CardTitle>Ringkasan berkas</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-[12px]">
                <div className="flex items-start gap-2.5 rounded-lg border border-line bg-canvas/60 p-3">
                  <FileText className="mt-0.5 size-4 shrink-0 text-accent-blue" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-navy-900">{file.name}</p>
                    <p className="text-[11px] text-muted">
                      {formatSize(file.size)} · {file.type.replace("application/", "").toUpperCase()}
                    </p>
                  </div>
                </div>

                {ocrResult ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-muted">Confidence OCR</span>
                      <Badge
                        variant={
                          ocrResult.confidence >= 80
                            ? "success"
                            : ocrResult.confidence >= 55
                              ? "warning"
                              : "danger"
                        }
                      >
                        {ocrResult.confidence}%
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted">Halaman dibaca</span>
                      <span className="font-medium text-navy-900">{ocrResult.pageCount}</span>
                    </div>
                    {ocrResult.truncated ? (
                      <p className="rounded-md bg-amber-50 p-2 text-[10.5px] leading-relaxed text-amber-800">
                        Dokumen lebih dari {MAX_OCR_PAGES} halaman. Hanya halaman awal yang
                        diproses; halaman lain tetap tersimpan di berkas asli.
                      </p>
                    ) : null}
                    {extractedMetadata.length > 0 ? (
                      <div>
                        <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-muted">
                          Metadata terdeteksi
                        </p>
                        <ul className="space-y-1">
                          {extractedMetadata.map((item) => (
                            <li
                              key={item.key}
                              className="flex items-start justify-between gap-2 rounded-md bg-canvas/70 px-2 py-1 text-[11px]"
                            >
                              <span className="min-w-0 truncate text-navy-800">{item.value}</span>
                              <span className="shrink-0 tabular text-slate-400">
                                {Math.round(item.confidence)}%
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <Alert tone="info" title="Tanpa hasil OCR">
                    Metadata diisi manual. Berkas tetap disimpan utuh.
                  </Alert>
                )}

                <div className="rounded-lg border border-line bg-canvas/70 p-3 text-[11px] leading-relaxed text-muted">
                  <ShieldCheck className="mb-1 size-3.5 text-teal" />
                  Berkas akan diberi checksum SHA-256 dan HMAC. Dokumen digital tidak menggantikan
                  arsip fisik asli.
                </div>

                {ocrResult ? (
                  <details className="rounded-lg border border-line bg-canvas/50 p-2.5">
                    <summary className="cursor-pointer text-[11.5px] font-medium text-navy-800">
                      Lihat teks OCR mentah
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap break-words text-[10.5px] leading-relaxed text-muted">
                      {ocrResult.text || "(Tidak ada teks yang terbaca)"}
                    </pre>
                  </details>
                ) : null}

                <div className="space-y-2 border-t border-line pt-3">
                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? <Loader2 className="animate-spin" /> : <UploadCloud />}
                    {submitting
                      ? uploadPercent !== null && uploadPercent < 100
                        ? `Mengunggah… ${uploadPercent}%`
                        : "Menyimpan…"
                      : batch && batch.total > 1
                        ? "Simpan & lanjut"
                        : "Simpan dokumen"}
                  </Button>
                  {submitting && uploadPercent !== null ? (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy-50">
                      <div
                        className="h-full rounded-full bg-accent-blue transition-[width] duration-200"
                        style={{ width: `${uploadPercent}%` }}
                      />
                    </div>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={retryOcr}
                    disabled={submitting || ocrRunning}
                  >
                    {ocrRunning ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                    Ulangi OCR
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full"
                    onClick={changeFile}
                    disabled={submitting}
                  >
                    Ganti berkas
                  </Button>
                </div>
              </CardContent>
            </Card>

            {!ocrResult && !ocrError ? (
              <Alert tone="warning" title="Periksa kembali">
                <span className="flex items-center gap-1">
                  <AlertTriangle className="size-3.5" /> Pastikan nomor dan tanggal tidak tertukar.
                </span>
              </Alert>
            ) : null}

            <Link
              href="/documents"
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-full")}
            >
              <ArrowLeft /> Batalkan unggahan
            </Link>
          </div>
        </form>
      ) : null}

      {step === "review" && !file ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <AlertTriangle className="size-6 text-amber-600" />
            <p className="text-[13px] text-muted">Berkas belum dipilih.</p>
            <Button onClick={changeFile}>Kembali ke pemilihan berkas</Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
