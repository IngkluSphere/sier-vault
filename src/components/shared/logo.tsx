import { cn } from "@/lib/utils/cn";

/**
 * Logo SIER-Vault - konsep "tumpukan arsip":
 * lingkaran luar putih, lingkaran dalam navy, dan dua baris dokumen di dalamnya.
 * Garis luar memakai currentColor sehingga tetap terbaca di latar terang
 * maupun navy.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={cn("size-6", className)} aria-hidden="true">
      <circle
        cx="16"
        cy="16"
        r="13"
        fill="#ffffff"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeOpacity="0.25"
      />
      <circle cx="16" cy="16" r="9.6" fill="#0a1f44" />
      <rect x="11.4" y="13.7" width="9.2" height="2.3" rx="1.15" fill="#ffffff" />
      <rect x="12.9" y="17.3" width="6.2" height="2.1" rx="1.05" fill="#2dd4bf" />
    </svg>
  );
}
