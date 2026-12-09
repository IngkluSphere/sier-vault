import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const GENESIS_HASH = "0".repeat(64);

export function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function hmacSha256(data: string): string {
  const key = process.env.AUDIT_HMAC_KEY;
  if (!key || key.length < 16) {
    throw new Error(
      "AUDIT_HMAC_KEY belum diatur (minimal 16 karakter). Periksa file .env",
    );
  }
  return createHmac("sha256", key).update(data).digest("hex");
}

/** Bandingkan dua hash secara konstan-waktu. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * JSON stabil: urutan key diurutkan agar hash selalu sama untuk isi yang sama.
 * Wajib dipakai untuk payload audit log.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value instanceof Date) return JSON.stringify(value.toISOString());

  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(",")}}`;
}
