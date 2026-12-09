import Link from "next/link";
import { FileQuestion } from "lucide-react";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-6">
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-surface p-6 text-center shadow-sm">
        <span className="mx-auto grid size-12 place-items-center rounded-xl bg-navy-50 text-navy-800">
          <FileQuestion className="size-6" />
        </span>
        <h1 className="mt-4 font-display text-lg font-semibold text-navy-900">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Tautan mungkin salah atau halaman telah dipindahkan.
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-flex h-10 items-center gap-2 rounded-[10px] bg-navy-900 px-4 text-sm font-medium text-white hover:bg-navy-800"
        >
          Kembali ke dashboard
        </Link>
      </div>
    </div>
  );
}
