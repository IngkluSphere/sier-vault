import { cn } from "@/lib/utils/cn";

/**
 * Watermark visual untuk pratinjau dokumen Rahasia.
 *
 * Ini adalah lapisan pencegah kebocoran secara visual, BUKAN proteksi DRM.
 * Screenshot tetap mungkin dilakukan; kontrol akses sebenarnya ada di server
 * (route /api/files memeriksa role dan divisi pada setiap permintaan).
 */
export function SecretWatermark({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  const marks = Array.from({ length: 18 });

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 z-10 select-none overflow-hidden",
        className,
      )}
    >
      <div className="absolute inset-[-45%] flex rotate-[-30deg] flex-wrap items-center justify-center gap-x-12 gap-y-10">
        {marks.map((_, index) => (
          <span
            key={index}
            className="whitespace-nowrap text-[13px] font-bold uppercase tracking-[0.3em] text-red-600/25"
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
