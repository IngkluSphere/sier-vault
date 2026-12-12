import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Token akses viewer 3D: ditandatangani HMAC-SHA256 oleh aplikasi utama,
 * berisi kode arsip + masa berlaku. QR hanya membawa token ini, bukan lokasi.
 *
 * Format: base64url(JSON payload) + "." + base64url(HMAC)
 * Payload: { code, exp (epoch detik) }
 */

const DEFAULT_TTL_SECONDS = 60 * 60 * 8; // 8 jam

export type ViewerTokenPayload = { code: string; exp: number };

function secret(): string {
  const value = process.env.VIEWER_TOKEN_SECRET ?? process.env.ARCHIVE_VIEW_TOKEN;
  if (!value || value.length < 16) {
    throw new Error("VIEWER_TOKEN_SECRET belum diatur (minimal 16 karakter).");
  }
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createViewerToken(code: string, ttlSeconds = DEFAULT_TTL_SECONDS): string {
  const payload: ViewerTokenPayload = {
    code: code.slice(0, 80),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifyViewerToken(token: string): ViewerTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;

  const expected = sign(encoded);
  const givenBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    givenBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(givenBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ViewerTokenPayload;
    if (typeof payload.code !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

/** URL viewer 3D lengkap dengan token, atau null bila alamat belum diatur. */
export function viewerUrlFor(code: string, token: string): string | null {
  const base = process.env.ARCHIVE_VIEWER_URL;
  if (!base) return null;
  const url = new URL(base);
  url.searchParams.set("code", code);
  url.searchParams.set("token", token);
  return url.toString();
}
