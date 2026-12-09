import { format, formatDistanceToNowStrict } from "date-fns";
import { id as localeId } from "date-fns/locale";

/** Ubah nilai Date/string/Prisma Decimal menjadi number yang aman. */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") return Number(value.replace(",", ".")) || 0;
  if (typeof value === "object" && value !== null && "toNumber" in value) {
    return Number((value as { toNumber: () => number }).toNumber());
  }
  return Number(value) || 0;
}

export function formatDate(value?: Date | string | null): string {
  if (!value) return "—";
  return format(new Date(value), "dd MMM yyyy", { locale: localeId });
}

export function formatDateTime(value?: Date | string | null): string {
  if (!value) return "—";
  return format(new Date(value), "dd MMM yyyy · HH:mm", { locale: localeId });
}

/** Rupiah penuh: Rp 4.500.000.000 */
export function formatRupiah(value: unknown): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(toNumber(value));
}

/** Rupiah ringkas untuk kartu dashboard: Rp 4,5 M */
export function formatRupiahCompact(value: unknown): string {
  const amount = toNumber(value);
  if (amount >= 1_000_000_000_000) return `Rp ${trim(amount / 1_000_000_000_000)} T`;
  if (amount >= 1_000_000_000) return `Rp ${trim(amount / 1_000_000_000)} M`;
  if (amount >= 1_000_000) return `Rp ${trim(amount / 1_000_000)} jt`;
  if (amount >= 1_000) return `Rp ${trim(amount / 1_000)} rb`;
  return formatRupiah(amount);
}

function trim(value: number): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(value);
}

export function formatNumber(value: unknown): string {
  return new Intl.NumberFormat("id-ID").format(toNumber(value));
}

/** Ukuran berkas ramah dibaca: KB untuk berkas kecil, MB untuk berkas besar. */
export function formatFileSize(bytes: unknown): string {
  const value = toNumber(bytes);
  if (value <= 0) return "0 KB";
  if (value < 1024 * 1024) return `${trim(value / 1024)} KB`;
  return `${trim(value / (1024 * 1024))} MB`;
}

/** Sisa hari sampai tanggal tertentu (negatif = sudah lewat). */
export function daysUntil(value?: Date | string | null): number | null {
  if (!value) return null;
  const target = new Date(value);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function formatRelative(value?: Date | string | null): string {
  if (!value) return "—";
  return formatDistanceToNowStrict(new Date(value), { addSuffix: true, locale: localeId });
}

export type ExpiryTone = "danger" | "warning" | "neutral" | "success";

export function expiryTone(days: number | null): ExpiryTone {
  if (days === null) return "neutral";
  if (days < 0) return "danger";
  if (days <= 30) return "danger";
  if (days <= 90) return "warning";
  return "success";
}

export function expiryLabel(days: number | null): string {
  if (days === null) return "Tanpa masa berlaku";
  if (days < 0) return `Lewat ${Math.abs(days)} hari`;
  if (days === 0) return "Berakhir hari ini";
  return `H-${days}`;
}
