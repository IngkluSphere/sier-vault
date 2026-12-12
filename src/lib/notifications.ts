export type NotificationTarget = { href: string; label: string };

/**
 * Tujuan "langsung menuju masalahnya" dari sebuah notifikasi.
 * Mengembalikan null bila tidak ada halaman yang relevan untuk role tersebut.
 */
export function notificationTarget(
  entityType: string | null,
  entityId: string | null,
  role: string,
): NotificationTarget | null {
  if (!entityId) return null;

  switch (entityType) {
    case "DOCUMENT":
      return { href: `/documents/${entityId}`, label: "Buka dokumen" };
    case "BORROW_REQUEST":
      return { href: `/borrowings/${entityId}`, label: "Buka peminjaman" };
    case "PHYSICAL_ARCHIVE":
      return { href: `/physical/${entityId}`, label: "Buka arsip fisik" };
    case "ARCHIVE_VIEWER":
      return {
        href: `/api/viewer-access?code=${encodeURIComponent(entityId)}`,
        label: "Buka visualisasi 3D",
      };
    case "CONTRACT_MONITORING":
      return { href: "/monitoring", label: "Buka monitoring" };
    case "BACKUP":
      return role === "ADMIN_KEARSIPAN"
        ? { href: "/settings/backup", label: "Buka backup" }
        : null;
    case "USER":
      return role === "ADMIN_KEARSIPAN"
        ? { href: `/settings/users/${entityId}`, label: "Buka pengguna" }
        : null;
    default:
      return null;
  }
}
