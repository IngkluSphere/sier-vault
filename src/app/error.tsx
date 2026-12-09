"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Home, RotateCcw } from "lucide-react";
import { LogoMark } from "@/components/shared/logo";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-6">
      <div className="animate-auth-card w-full max-w-md rounded-[var(--radius-card)] border border-line bg-surface p-7 text-center shadow-[0_24px_48px_-32px_rgba(15,23,42,0.28)]">
        <div className="mx-auto grid size-12 place-items-center rounded-xl bg-navy-900 text-white">
          <LogoMark className="size-7" />
        </div>
        <h1 className="mt-4 font-display text-lg font-semibold text-navy-900">
          Terjadi kesalahan
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
          Permintaan tidak dapat diproses. Coba muat ulang halaman. Jika masalah berlanjut,
          periksa log server dan pastikan database berjalan.
        </p>
        {error.digest ? (
          <p className="mt-2 text-[11px] text-slate-400">Referensi: {error.digest}</p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-navy-900 px-4 text-sm font-medium text-white transition-colors hover:bg-navy-800"
          >
            <RotateCcw className="size-4" /> Coba lagi
          </button>
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line bg-surface px-4 text-sm font-medium text-navy-900 transition-colors hover:bg-navy-50"
          >
            <Home className="size-4" /> Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
