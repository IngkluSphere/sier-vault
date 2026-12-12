import { NextResponse } from "next/server";
import { verifyViewerToken } from "@/lib/services/viewer-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Verifikasi token viewer 3D (dipanggil server 3D dengan token layanan).
 * Token pengguna ditandatangani HMAC oleh aplikasi utama; kunci tidak
 * pernah dikirim ke viewer.
 */
export async function GET(request: Request) {
  const expected = process.env.ARCHIVE_VIEW_TOKEN;
  if (!expected || expected.length < 16) {
    return NextResponse.json(
      { error: "ARCHIVE_VIEW_TOKEN belum diatur di server." },
      { status: 503 },
    );
  }

  if ((request.headers.get("authorization") ?? "") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Tidak berwenang." }, { status: 401 });
  }

  const token = new URL(request.url).searchParams.get("token") ?? "";
  const payload = verifyViewerToken(token);

  if (!payload) {
    return NextResponse.json({ valid: false }, { status: 401 });
  }

  return NextResponse.json(
    {
      valid: true,
      code: payload.code,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
