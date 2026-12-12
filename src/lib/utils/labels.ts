export const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  PENDING_VERIFICATION: "Menunggu verifikasi",
  APPROVED: "Disetujui",
  ARCHIVED: "Arsip resmi",
  REJECTED: "Ditolak",
  EXPIRED: "Kedaluwarsa",
};

export const AVAILABILITY_LABELS: Record<string, string> = {
  STORED: "Tersimpan",
  BORROWED: "Dipinjam",
  UNDER_REVIEW: "Dalam pemeriksaan",
  MOVED: "Dipindahkan",
  MISSING: "Tidak ditemukan",
  DAMAGED: "Rusak",
};

export const CONDITION_LABELS: Record<string, string> = {
  BAIK: "Baik",
  RUSAK_RINGAN: "Rusak ringan",
  RUSAK_BERAT: "Rusak berat",
};

export const BORROW_STATUS_LABELS: Record<string, string> = {
  SUBMITTED: "Menunggu persetujuan",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  HANDED_OVER: "Sedang dipinjam",
  RETURNED: "Dikembalikan",
  OVERDUE: "Terlambat",
  CANCELLED: "Dibatalkan",
};

export const FOLLOW_UP_LABELS: Record<string, string> = {
  BELUM_DITINDAKLANJUTI: "Belum ditindaklanjuti",
  DALAM_PROSES: "Dalam proses",
  MENUNGGU_PERSETUJUAN: "Menunggu persetujuan",
  BERHASIL_DIPERPANJANG: "Berhasil diperpanjang",
  TIDAK_DIPERPANJANG: "Tidak diperpanjang",
};

export const INTEGRITY_LABELS: Record<string, string> = {
  VALID: "Valid",
  INVALID: "Tidak valid",
  UNVERIFIED: "Belum diverifikasi",
};

export const ACTION_LABELS: Record<string, string> = {
  LOGIN: "Masuk",
  LOGOUT: "Keluar",
  LOGIN_FAILED: "Gagal masuk",
  DOCUMENT_CREATED: "Unggah dokumen",
  DOCUMENT_UPDATED: "Ubah metadata",
  DOCUMENT_DELETED: "Hapus dokumen",
  DOCUMENT_DOWNLOADED: "Unduh dokumen",
  DOCUMENT_PREVIEWED: "Pratinjau dokumen",
  DOCUMENT_VERIFIED: "Verifikasi dokumen",
  DOCUMENT_SUBMITTED: "Ajukan verifikasi",
  DOCUMENT_REJECTED: "Tolak dokumen",
  DOCUMENT_ARCHIVED: "Tetapkan arsip resmi",
  MONITORING_UPDATED: "Ubah tindak lanjut kontrak",
  MONITORING_RUN: "Pemeriksaan monitoring",
  REPORT_EXPORTED: "Ekspor laporan",
  DOCUMENT_ACCESS_DENIED: "Akses berkas ditolak",
  DOCUMENT_VERSION_ADDED: "Tambah versi baru",
  DOCUMENT_VERSION_RESTORED: "Pulihkan versi dokumen",
  HASH_VERIFIED: "Verifikasi integritas",
  BORROW_REQUESTED: "Ajukan peminjaman",
  BORROW_APPROVED: "Setujui peminjaman",
  BORROW_REJECTED: "Tolak peminjaman",
  BORROW_HANDED_OVER: "Serah terima dokumen",
  BORROW_RETURNED: "Pengembalian dokumen",
  BORROW_EXTENDED: "Perpanjang peminjaman",
  BORROW_CANCELLED: "Batalkan peminjaman",
  PHYSICAL_REGISTERED: "Daftarkan arsip fisik",
  PHYSICAL_DELETED: "Hapus arsip fisik",
  LOCATION_CREATED: "Tambah lokasi arsip",
  LOCATION_UPDATED: "Ubah lokasi arsip",
  LOCATION_DELETED: "Hapus lokasi arsip",
  PHYSICAL_MOVED: "Pindah lokasi arsip",
  PHYSICAL_CONDITION_UPDATED: "Ubah kondisi arsip",
  USER_CREATED: "Tambah pengguna",
  USER_REGISTERED: "Pendaftaran akun",
  USER_APPROVED: "Setujui pendaftaran",
  USER_REJECTED: "Tolak pendaftaran",
  USER_UPDATED: "Ubah pengguna",
  USER_ROLE_CHANGED: "Ubah hak akses",
  BACKUP_CREATED: "Buat backup",
  BACKUP_DOWNLOADED: "Unduh backup",
  BACKUP_RESTORED: "Impor backup",
  DATA_EXPORTED: "Ekspor data",
  QR_GENERATED: "Generate QR Code",
};

export function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

export type BadgeTone = "default" | "outline" | "success" | "warning" | "danger" | "info" | "teal" | "navy";

export function integrityTone(status: string): BadgeTone {
  if (status === "VALID") return "success";
  if (status === "INVALID") return "danger";
  return "outline";
}

export function expiryToneToBadge(tone: "danger" | "warning" | "neutral" | "success"): BadgeTone {
  if (tone === "danger") return "danger";
  if (tone === "warning") return "warning";
  if (tone === "success") return "success";
  return "outline";
}
