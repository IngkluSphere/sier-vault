import "server-only";
import type { Confidentiality, Prisma } from "@prisma/client";
import type { CurrentUser } from "@/lib/auth/session";

/**
 * Filter dokumen sesuai kewenangan role. WAJIB dipakai di setiap query daftar
 * dokumen (bukan hanya menyembunyikan menu di frontend).
 */
export function documentScopeFor(user: CurrentUser): Prisma.DocumentWhereInput {
  const base: Prisma.DocumentWhereInput = { deletedAt: null };
  const division = user.divisionId ?? "__none__";

  if (user.role === "ADMIN_KEARSIPAN" || user.role === "MANAGER") return base;

  if (user.role === "HUKUM_BISNIS") {
    return {
      ...base,
      OR: [
        { confidentiality: { in: ["PUBLIK", "INTERNAL"] } },
        { confidentiality: { in: ["TERBATAS", "RAHASIA"] }, divisionId: division },
      ],
    };
  }

  // Staf Umum: boleh melihat metadata Terbatas, tetapi akses file dibatasi
  // oleh canAccessFile().
  return {
    ...base,
    OR: [
      { confidentiality: { in: ["PUBLIK", "INTERNAL", "TERBATAS"] } },
      { divisionId: division, confidentiality: "INTERNAL" },
    ],
  };
}

export const confidentialityValues: Record<string, Confidentiality> = {
  PUBLIK: "PUBLIK",
  INTERNAL: "INTERNAL",
  TERBATAS: "TERBATAS",
  RAHASIA: "RAHASIA",
};
