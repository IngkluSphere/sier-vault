/**
 * Definisi role & matriks hak akses.
 * File ini murni (tanpa Prisma / Node API) sehingga aman dipakai di
 * server component maupun client component.
 */

export const ROLE = {
  ADMIN_KEARSIPAN: "ADMIN_KEARSIPAN",
  MANAGER: "MANAGER",
  HUKUM_BISNIS: "HUKUM_BISNIS",
  STAF_UMUM: "STAF_UMUM",
} as const;

export type RoleCode = (typeof ROLE)[keyof typeof ROLE];

export const ROLE_LABELS: Record<RoleCode, string> = {
  ADMIN_KEARSIPAN: "Admin Kearsipan",
  MANAGER: "Manager",
  HUKUM_BISNIS: "Divisi Hukum & Bisnis",
  STAF_UMUM: "Staf Umum",
};

export const CONFIDENTIALITY_LEVELS = [
  "PUBLIK",
  "INTERNAL",
  "TERBATAS",
  "RAHASIA",
] as const;

export type ConfidentialityLevel = (typeof CONFIDENTIALITY_LEVELS)[number];

export const CONFIDENTIALITY_LABELS: Record<ConfidentialityLevel, string> = {
  PUBLIK: "Publik",
  INTERNAL: "Internal",
  TERBATAS: "Terbatas",
  RAHASIA: "Rahasia",
};

export type Permission =
  | "document.view"
  | "document.upload"
  | "document.edit"
  | "document.delete"
  | "document.download"
  | "document.verify"
  | "physical.manage"
  | "location.manage"
  | "borrow.request"
  | "borrow.manage"
  | "approval.decide"
  | "monitoring.view"
  | "report.view"
  | "audit.view"
  | "user.manage"
  | "backup.manage";

const ADMIN_PERMISSIONS: Permission[] = [
  "document.view",
  "document.upload",
  "document.edit",
  "document.delete",
  "document.download",
  "document.verify",
  "physical.manage",
  "location.manage",
  "borrow.request",
  "borrow.manage",
  "approval.decide",
  "monitoring.view",
  "report.view",
  "audit.view",
  "user.manage",
  "backup.manage",
];

const MANAGER_PERMISSIONS: Permission[] = [
  "document.view",
  "document.upload",
  "document.edit",
  "document.download",
  "document.verify",
  "physical.manage",
  "borrow.request",
  "borrow.manage",
  "approval.decide",
  "monitoring.view",
  "report.view",
  "audit.view",
];

const LEGAL_PERMISSIONS: Permission[] = [
  "document.view",
  "document.upload",
  "document.edit",
  "document.download",
  "borrow.request",
  "monitoring.view",
  "report.view",
];

const STAFF_PERMISSIONS: Permission[] = [
  "document.view",
  "document.upload",
  "document.edit",
  "document.download",
  "borrow.request",
  "report.view",
];

export const ROLE_PERMISSIONS: Record<RoleCode, Permission[]> = {
  ADMIN_KEARSIPAN: ADMIN_PERMISSIONS,
  MANAGER: MANAGER_PERMISSIONS,
  HUKUM_BISNIS: LEGAL_PERMISSIONS,
  STAF_UMUM: STAFF_PERMISSIONS,
};

export function can(role: RoleCode, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/**
 * Level kerahasiaan yang boleh DILIHAT (metadata) oleh sebuah role.
 * Akses file (preview/download) dihitung terpisah lewat canAccessFile().
 */
export function visibleLevels(role: RoleCode): ConfidentialityLevel[] {
  switch (role) {
    case "ADMIN_KEARSIPAN":
      return ["PUBLIK", "INTERNAL", "TERBATAS", "RAHASIA"];
    case "MANAGER":
      return ["PUBLIK", "INTERNAL", "TERBATAS", "RAHASIA"];
    case "HUKUM_BISNIS":
      return ["PUBLIK", "INTERNAL", "TERBATAS", "RAHASIA"];
    case "STAF_UMUM":
      return ["PUBLIK", "INTERNAL", "TERBATAS"];
  }
}

/**
 * Boleh membuka file (preview / download)?
 * - Publik & Internal: semua role.
 * - Terbatas: Admin + pemilik divisi. Staf Umum hanya metadata.
 * - Rahasia: Admin + pemilik divisi.
 */
export function canAccessFile(
  role: RoleCode,
  level: ConfidentialityLevel,
  userDivisionId: string | null,
  documentDivisionId: string,
): boolean {
  if (role === "ADMIN_KEARSIPAN") return true;
  if (level === "PUBLIK" || level === "INTERNAL") return true;

  const sameDivision = Boolean(userDivisionId) && userDivisionId === documentDivisionId;
  if (role === "HUKUM_BISNIS" || role === "MANAGER") return sameDivision;
  return false;
}

/** Kategori yang boleh diunggah tiap role (berdasarkan kode kategori). */
export function canUploadCategory(role: RoleCode, categoryCode: string): boolean {
  const code = categoryCode.toUpperCase();
  if (role === "ADMIN_KEARSIPAN" || role === "MANAGER") return true;
  if (role === "HUKUM_BISNIS") {
    return ["KONTRAK", "IZIN", "SERTIFIKAT_TANAH", "DOKUMEN_LEGAL"].includes(code);
  }
  return ["SOP", "OPERASIONAL", "INTERNAL", "DOKUMEN_LAINNYA", "LAINNYA", "TEKNIK"].includes(code);
}

/**
 * Tingkat kerahasiaan yang boleh DIPILIH saat mengunggah.
 * Mencegah Staf Umum menandai dokumennya "Rahasia" lalu mengunci Admin.
 */
export function canSetConfidentiality(
  role: RoleCode,
  level: ConfidentialityLevel,
): boolean {
  if (role === "ADMIN_KEARSIPAN" || role === "MANAGER") return true;
  if (role === "HUKUM_BISNIS") return true;
  return level === "PUBLIK" || level === "INTERNAL";
}

type EditableDocument = {
  uploaderId: string;
  divisionId: string;
  status: string;
};

/** Siapa yang boleh mengubah metadata dokumen. */
export function canEditDocument(
  role: RoleCode,
  userId: string,
  userDivisionId: string | null,
  document: EditableDocument,
): boolean {
  if (role === "ADMIN_KEARSIPAN") return true;
  if (role === "MANAGER") {
    if (document.uploaderId === userId) return true;
    return Boolean(userDivisionId) && userDivisionId === document.divisionId;
  }
  if (role === "HUKUM_BISNIS") {
    return Boolean(userDivisionId) && userDivisionId === document.divisionId;
  }
  return document.uploaderId === userId && document.status === "DRAFT";
}

/**
 * Nomor boks / lokasi penyimpanan hanya ditampilkan untuk Admin & Manager,
 * atau peminjam yang pengajuannya sudah disetujui (APPROVED/HANDED_OVER/OVERDUE).
 * Jadi staf harus mendapat persetujuan Admin dulu sebelum tahu lokasinya.
 */
export function canViewBoxLocation(role: RoleCode, hasApprovedBorrow = false): boolean {
  if (role === "ADMIN_KEARSIPAN" || role === "MANAGER") return true;
  return hasApprovedBorrow;
}

/** Status peminjaman yang membuka lokasi boks bagi peminjam. */
export const LOCATION_GRANTING_BORROW_STATUSES = ["APPROVED", "HANDED_OVER", "OVERDUE"] as const;

/** Sembunyikan segmen boks dari kode fisik, mis. ARS-A2-BOKS-01-005 → ARS-•••-005. */
export function maskPhysicalCode(code: string): string {
  return code.replace(/^(ARS)-.*-(\d{3})$/, "$1-•••-$2");
}

export function isAdmin(role: RoleCode): boolean {
  return role === "ADMIN_KEARSIPAN";
}
