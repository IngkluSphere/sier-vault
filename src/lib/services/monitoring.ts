import type { ExpiryBucket, FollowUpStatus } from "@prisma/client";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Sisa hari menuju tanggal kedaluwarsa (negatif = sudah lewat). */
export function daysUntilDate(validUntil: Date | null, now = new Date()): number | null {
  if (!validUntil) return null;
  const target = new Date(validUntil);
  target.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / DAY_MS);
}

/**
 * Bucket monitoring:
 * - tindak lanjut selesai → RENEWED
 * - sedang diproses → IN_PROGRESS
 * - selain itu berdasarkan sisa hari: OVERDUE / H30 / H90 / NONE
 */
export function computeBucket(
  validUntil: Date | null,
  followUp: FollowUpStatus,
  now = new Date(),
): ExpiryBucket {
  if (followUp === "BERHASIL_DIPERPANJANG") return "RENEWED";
  if (followUp === "DALAM_PROSES" || followUp === "MENUNGGU_PERSETUJUAN") return "IN_PROGRESS";

  const days = daysUntilDate(validUntil, now);
  if (days === null) return "NONE";
  if (days < 0) return "OVERDUE";
  if (days <= 30) return "H30";
  if (days <= 90) return "H90";
  return "NONE";
}

const EXPOSURE_BUCKETS: ExpiryBucket[] = ["H90", "H30", "OVERDUE"];
const OPEN_FOLLOW_UPS: FollowUpStatus[] = [
  "BELUM_DITINDAKLANJUTI",
  "DALAM_PROSES",
  "MENUNGGU_PERSETUJUAN",
];

/**
 * Revenue at Risk = nilai kontrak yang mendekati/melewati tempo DAN belum
 * ditindaklanjuti tuntas. Contract Exposure adalah nilai kontrak yang
 * mendekati tempo tanpa memandang tindak lanjut.
 */
export function computeAtRisk(
  bucket: ExpiryBucket,
  followUp: FollowUpStatus,
  hasValue: boolean,
): boolean {
  if (!hasValue) return false;
  return EXPOSURE_BUCKETS.includes(bucket) && OPEN_FOLLOW_UPS.includes(followUp);
}

export const BUCKET_LABELS: Record<string, string> = {
  NONE: "Aman",
  H90: "H-90",
  H30: "H-30",
  OVERDUE: "Lewat tempo",
  RENEWED: "Sudah diperpanjang",
  IN_PROGRESS: "Dalam proses",
};
