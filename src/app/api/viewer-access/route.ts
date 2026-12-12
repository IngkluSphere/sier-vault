import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { canViewBoxLocation } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { createViewerToken, viewerUrlFor } from "@/lib/services/viewer-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Membuat token 3D sekali pakai untuk satu arsip lalu mengarahkan ke viewer.
 * Dipakai tautan notifikasi "Buka visualisasi 3D".
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = (url.searchParams.get("code") ?? "").trim().slice(0, 80);

  const user = await getCurrentUser();
  if (!user) {
    const next = `${url.pathname}${url.search}`;
    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(next)}`, request.url),
      303,
    );
  }

  if (!code) {
    return NextResponse.redirect(new URL("/notifications?error=Kode%20arsip%20kosong", request.url), 303);
  }

  const archive = await prisma.physicalArchive.findFirst({
    where: {
      physicalCode: code,
      deletedAt: null,
      document: documentScopeFor(user),
    },
    select: { id: true },
  });

  if (!archive) {
    return NextResponse.redirect(
      new URL("/notifications?error=Arsip%20tidak%20ditemukan%20atau%20di%20luar%20kewenangan", request.url),
      303,
    );
  }

  const approvedBorrow = await prisma.borrowRequest.count({
    where: {
      physicalArchiveId: archive.id,
      requesterId: user.id,
      status: { in: ["APPROVED", "HANDED_OVER", "OVERDUE"] },
    },
  });

  if (!canViewBoxLocation(user.role, approvedBorrow > 0)) {
    return NextResponse.redirect(
      new URL(`/physical/${archive.id}?error=Lokasi%20boks%20belum%20disetujui%20Admin`, request.url),
      303,
    );
  }

  const token = createViewerToken(code);
  const viewerUrl = viewerUrlFor(code, token);

  if (!viewerUrl) {
    return NextResponse.redirect(
      new URL("/notifications?error=ARCHIVE_VIEWER_URL%20belum%20diatur", request.url),
      303,
    );
  }

  return NextResponse.redirect(viewerUrl, 303);
}
