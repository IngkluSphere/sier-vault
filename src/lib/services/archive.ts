import "server-only";
import type { Prisma } from "@prisma/client";

/** Label jenis lokasi untuk pesan validasi & audit. */
export const LOCATION_LABELS: Record<string, string> = {
  building: "Gedung",
  room: "Ruangan",
  cabinet: "Lemari",
  shelf: "Rak",
  box: "Boks",
};

export type LocationPath = {
  building?: string;
  room?: string;
  cabinet?: string;
  shelf?: string;
  box?: string;
};

/** Gabungkan jalur lokasi menjadi satu baris "Gedung › Ruang › ...". */
export function locationPathText(path: LocationPath): string {
  return [path.building, path.room, path.cabinet, path.shelf, path.box]
    .filter((part): part is string => Boolean(part))
    .join(" › ");
}

type BoxWithParents = Prisma.ArchiveBoxGetPayload<{
  include: {
    shelf: {
      include: {
        cabinet: {
          include: {
            room: { include: { building: true } };
          };
        };
      };
    };
  };
}>;

export function boxLocationPath(box: BoxWithParents): LocationPath {
  return {
    building: box.shelf.cabinet.room.building.name,
    room: box.shelf.cabinet.room.name,
    cabinet: box.shelf.cabinet.name,
    shelf: box.shelf.name,
    box: box.name,
  };
}

/** Kode arsip fisik berurutan per tahun, aman terhadap bentrok. */
export async function nextPhysicalCode(
  tx: Prisma.TransactionClient,
  year = new Date().getFullYear(),
): Promise<string> {
  const prefix = `ARS-${year}-`;
  const used = await tx.physicalArchive.count({
    where: { physicalCode: { startsWith: prefix } },
  });

  for (let offset = 1; offset <= 50; offset += 1) {
    const code = `${prefix}${String(used + offset).padStart(4, "0")}`;
    const exists = await tx.physicalArchive.findUnique({
      where: { physicalCode: code },
      select: { id: true },
    });
    if (!exists) return code;
  }

  return `${prefix}${Date.now().toString(36).toUpperCase()}`;
}

/** Nomor pengajuan peminjaman: PJM/2026/0001. */
export async function nextBorrowNumber(
  tx: Prisma.TransactionClient,
  year = new Date().getFullYear(),
): Promise<string> {
  const prefix = `PJM/${year}/`;
  const used = await tx.borrowRequest.count({
    where: { requestNo: { startsWith: prefix } },
  });

  for (let offset = 1; offset <= 50; offset += 1) {
    const number = `${prefix}${String(used + offset).padStart(4, "0")}`;
    const exists = await tx.borrowRequest.findUnique({
      where: { requestNo: number },
      select: { id: true },
    });
    if (!exists) return number;
  }

  return `${prefix}${Date.now().toString(36).toUpperCase()}`;
}

/** Status pengajuan yang masih "hidup" (menahan stok fisik). */
export const ACTIVE_BORROW_STATUSES = ["SUBMITTED", "APPROVED", "HANDED_OVER", "OVERDUE"] as const;

/** Status peminjaman yang membuat dokumen fisik tercatat keluar dari boks. */
export const OUT_BORROW_STATUSES = ["HANDED_OVER", "OVERDUE"] as const;
