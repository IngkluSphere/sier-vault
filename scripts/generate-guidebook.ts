/**
 * Membuat buku panduan PDF SIER-Vault di docs/Panduan-SIER-Vault.pdf.
 * Jalankan: npm run docs:guidebook
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 52;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;

const NAVY = rgb(0.04, 0.12, 0.27);
const TEAL = rgb(0.08, 0.62, 0.58);
const MUTED = rgb(0.39, 0.44, 0.5);
const INK = rgb(0.1, 0.13, 0.18);

function toWinAnsi(value: string): string {
  const map: Record<string, string> = {
    "›": ">",
    "·": "-",
    "→": "->",
    "←": "<-",
    "≤": "<=",
    "≥": ">=",
    "–": "-",
    "—": "-",
    "“": '"',
    "”": '"',
    "‘": "'",
    "’": "'",
    "•": "*",
    "…": "...",
    "×": "x",
    "✅": "[ok]",
    "⏳": "[...]",
    "≠": "!=",
    "±": "+/-",
  };
  return Array.from(value)
    .map((char) => {
      if (map[char]) return map[char];
      const code = char.codePointAt(0) ?? 0;
      return code <= 255 ? char : "?";
    })
    .join("");
}

type Ctx = {
  pdf: PDFDocument;
  page: PDFPage;
  y: number;
  font: PDFFont;
  bold: PDFFont;
};

async function newPage(ctx: Omit<Ctx, "page" | "y">): Promise<Ctx> {
  const page = ctx.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  return { ...ctx, page, y: PAGE_HEIGHT - MARGIN };
}

function ensureSpace(ctx: Ctx, needed: number): Ctx {
  if (ctx.y - needed < MARGIN + 20) {
    const page = ctx.pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    return { ...ctx, page, y: PAGE_HEIGHT - MARGIN };
  }
  return ctx;
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = toWinAnsi(text).split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawLines(
  ctx: Ctx,
  text: string,
  options: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; indent?: number; gap?: number } = {},
): Ctx {
  const size = options.size ?? 10;
  const font = options.font ?? ctx.font;
  const color = options.color ?? INK;
  const indent = options.indent ?? 0;
  const lineHeight = size * 1.45;
  const lines = wrap(text, font, size, CONTENT_WIDTH - indent);
  let next = ctx;
  for (const line of lines) {
    next = ensureSpace(next, lineHeight);
    next.page.drawText(line, { x: MARGIN + indent, y: next.y, size, font, color });
    next.y -= lineHeight;
  }
  next.y -= options.gap ?? 0;
  return next;
}

function heading(ctx: Ctx, text: string, level: 1 | 2 = 1): Ctx {
  const size = level === 1 ? 16 : 12;
  let next = ensureSpace(ctx, size * 2.2);
  next.y -= level === 1 ? 10 : 6;
  next = drawLines(next, text, {
    size,
    font: next.bold,
    color: level === 1 ? NAVY : TEAL,
    gap: 2,
  });
  if (level === 1) {
    next.page.drawLine({
      start: { x: MARGIN, y: next.y + 2 },
      end: { x: PAGE_WIDTH - MARGIN, y: next.y + 2 },
      thickness: 0.8,
      color: rgb(0.85, 0.89, 0.94),
    });
    next.y -= 6;
  }
  return next;
}

function bullet(ctx: Ctx, text: string): Ctx {
  let next = ctx;
  next = ensureSpace(next, 14);
  next.page.drawCircle({ x: MARGIN + 3, y: next.y + 3.2, size: 1.6, color: TEAL });
  return drawLines(next, text, { size: 9.5, indent: 12 });
}

function kv(ctx: Ctx, key: string, value: string): Ctx {
  let next = ensureSpace(ctx, 14);
  next.page.drawText(toWinAnsi(key), {
    x: MARGIN,
    y: next.y,
    size: 9.5,
    font: next.bold,
    color: NAVY,
  });
  const keyWidth = next.bold.widthOfTextAtSize(toWinAnsi(key), 9.5);
  const lines = wrap(value, next.font, 9.5, CONTENT_WIDTH - keyWidth - 6);
  next.page.drawText(lines[0] ?? "", {
    x: MARGIN + keyWidth + 6,
    y: next.y,
    size: 9.5,
    font: next.font,
    color: INK,
  });
  next.y -= 13.8;
  for (const line of lines.slice(1)) {
    next = ensureSpace(next, 13.8);
    next.page.drawText(line, { x: MARGIN + keyWidth + 6, y: next.y, size: 9.5, font: next.font, color: INK });
    next.y -= 13.8;
  }
  return next;
}

async function main() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  pdf.setTitle("SIER-Vault - Panduan Program dan Penggunaan");
  pdf.setAuthor("SIER-Vault");
  pdf.setSubject("Panduan penggunaan aplikasi manajemen arsip fisik dan digital");

  // ------------------------------- COVER -------------------------------
  const cover = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  cover.drawRectangle({ x: 0, y: PAGE_HEIGHT - 250, width: PAGE_WIDTH, height: 250, color: NAVY });
  cover.drawText("SIER-Vault", {
    x: MARGIN,
    y: PAGE_HEIGHT - 110,
    size: 34,
    font: bold,
    color: rgb(1, 1, 1),
  });
  cover.drawText("Sistem Manajemen Arsip & Pengaman Aset Legal Cerdas", {
    x: MARGIN,
    y: PAGE_HEIGHT - 140,
    size: 12,
    font,
    color: rgb(0.75, 0.82, 0.92),
  });
  cover.drawText("Panduan Program & Tata Cara Penggunaan", {
    x: MARGIN,
    y: PAGE_HEIGHT - 200,
    size: 16,
    font: bold,
    color: rgb(0.37, 0.92, 0.86),
  });
  cover.drawText(toWinAnsi("Prototipe demonstrasi - Surabaya Innovathon 2026"), {
    x: MARGIN,
    y: PAGE_HEIGHT - 290,
    size: 10,
    font,
    color: MUTED,
  });
  cover.drawText(toWinAnsi("Seluruh data di aplikasi ini adalah ilustrasi."), {
    x: MARGIN,
    y: PAGE_HEIGHT - 306,
    size: 10,
    font,
    color: MUTED,
  });
  cover.drawText(`Versi dokumen: ${new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" })}`, {
    x: MARGIN,
    y: PAGE_HEIGHT - 330,
    size: 9.5,
    font,
    color: MUTED,
  });

  let ctx: Ctx = {
    pdf,
    page: pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]),
    y: PAGE_HEIGHT - MARGIN,
    font,
    bold,
  };

  // ------------------------------ DAFTAR ISI ------------------------------
  ctx = heading(ctx, "Isi Panduan", 2);
  for (const item of [
    "1. Deskripsi Program",
    "2. Peran Pengguna & Akun Demo",
    "3. Menjalankan Aplikasi",
    "4. Tata Cara Penggunaan (per modul)",
    "5. Deployment & Konfigurasi",
    "6. Pertanyaan Umum",
    "7. Keamanan & Batasan",
    "8. Troubleshooting",
  ]) {
    ctx = bullet(ctx, item);
  }

  // ------------------------------ RINGKASAN ------------------------------
  ctx = heading(ctx, "1. Deskripsi Program");
  ctx = drawLines(
    ctx,
    "SIER-Vault adalah aplikasi web manajemen arsip perusahaan yang mengelola dokumen legal dalam dua bentuk sekaligus: berkas digital (PDF/JPG/PNG beserta versi, OCR, dan checksum) dan dokumen fisik asli (lokasi boks berjenjang, QR Code, peminjaman, dan pengembalian). Aplikasi dirancang untuk kebutuhan kawasan industri: kontrak, izin usaha, sertifikat tanah, dokumen legal, SOP, dokumen operasional, dan dokumen teknik.",
  );
  ctx = drawLines(
    ctx,
    "Tujuan utamanya: dokumen mudah ditemukan, lokasi aslinya terlacak, peminjaman terkendali, integritas berkas dapat diperiksa, dan masa berlaku kontrak/izin terpantau sebelum terlambat.",
  );

  ctx = heading(ctx, "Fitur utama", 2);
  for (const item of [
    "Arsip digital: unggah PDF/JPG/PNG (maks. 15 MB), OCR Tesseract.js di browser, auto-tagging metadata, pencarian termasuk teks OCR, filter, dan pagination.",
    "Versi dokumen: setiap revisi menyimpan berkas dan checksum sendiri; versi lama tidak ditimpa.",
    "Alur persetujuan: Draft, Menunggu verifikasi, Disetujui, Arsip resmi, dengan catatan keputusan dan riwayat.",
    "Integritas: SHA-256 per berkas, HMAC tanda tangan hash, verifikasi ulang dari UI, audit log ber-hash-chain.",
    "Arsip fisik: registrasi ke boks, hierarki Gedung-Ruangan-Lemari-Rak-Boks, kapasitas, kondisi, status keberadaan, riwayat perpindahan.",
    "QR Code: label siap cetak dan scan untuk membuka detail arsip dengan pemeriksaan kewenangan.",
    "Peminjaman: pengajuan, persetujuan, serah terima, pengembalian dengan verifikasi kondisi, notifikasi di setiap langkah.",
    "Monitoring kontrak: bucket H-90/H-30/lewat tempo, tindak lanjut, Contract Exposure dan Revenue at Risk yang dibedakan.",
    "Laporan: 10 jenis laporan dengan pratinjau dan ekspor PDF serta Excel (CSV).",
  ]) {
    ctx = bullet(ctx, item);
  }

  // -------------------------------- PERAN --------------------------------
  ctx = heading(ctx, "2. Peran Pengguna & Akun Demo");
  ctx = kv(ctx, "Admin Kearsipan:", "mengelola seluruh dokumen, lokasi, arsip fisik, verifikasi/approval, peminjaman, pengguna, audit log, dan laporan.");
  ctx = kv(ctx, "Manager:", "mengelola arsip dan arsip fisik, memberi keputusan persetujuan, menangani peminjaman, monitoring kontrak, dan audit log; tanpa kelola pengguna/lokasi.");
  ctx = kv(ctx, "Divisi Hukum & Bisnis:", "mengelola kontrak/izin, memantau masa berlaku dan Revenue at Risk, mengajukan peminjaman.");
  ctx = kv(ctx, "Staf Umum:", "mengunggah dokumen Internal/Publik, mencari dokumen sesuai kewenangan, mengajukan peminjaman dan memantau statusnya.");
  ctx = kv(ctx, "Ringkas:", "Admin mengelola semuanya; Manager mengelola arsip & persetujuan tanpa pengguna/lokasi; Hukum fokus kontrak, izin, monitoring; Staf fokus dokumen internal dan peminjaman.");
  ctx = drawLines(ctx, "Kata sandi semua akun demo: SierVault#2026", { size: 9.5, font: bold, gap: 3 });
  for (const akun of [
    "admin@sier-vault.test - Admin Kearsipan, divisi Kearsipan",
    "manager@sier-vault.test - Manager, divisi Kearsipan",
    "hukum@sier-vault.test - Divisi Hukum & Bisnis",
    "staf@sier-vault.test - Staf Umum, divisi Umum & Operasional",
    "teknik@sier-vault.test - Staf Umum, divisi Teknik & Pemeliharaan (uji batas divisi)",
  ]) {
    ctx = bullet(ctx, akun);
  }

  // ----------------------------- MENJALANKAN -----------------------------
  ctx = heading(ctx, "3. Menjalankan Aplikasi");
  ctx = drawLines(ctx, "Prasyarat: Node.js 20+, MySQL/MariaDB (XAMPP/Laragon), dan Visual Studio Code.", { size: 9.5 });
  for (const step of [
    "Buka folder proyek di VS Code, lalu jalankan npm install.",
    "Nyalakan MySQL, buat database: CREATE DATABASE sier_vault CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;",
    "Salin .env.example menjadi .env, sesuaikan DATABASE_URL, AUTH_SECRET (min. 32 karakter), dan AUDIT_HMAC_KEY.",
    "Jalankan npx prisma migrate deploy lalu npm run db:seed untuk data demo.",
    "Jalankan npm run dev dan buka http://localhost:3000.",
    "Untuk produksi: npm run build lalu npm start (wajib mengatur cookie secure/HTTPS).",
  ]) {
    ctx = bullet(ctx, step);
  }
  ctx = drawLines(ctx, "Perintah tambahan: npm run audit:verify (memeriksa rantai audit), npm run monitoring:run (pemeriksaan kontrak terjadwal), npm run docs:guidebook (membuat PDF ini).", { size: 9, color: MUTED });

  // ------------------------------ PENGGUNAAN ------------------------------
  ctx = heading(ctx, "4. Tata Cara Penggunaan");

  ctx = heading(ctx, "4.1 Masuk dan keluar", 2);
  for (const step of [
    "Buka /login. Isi email dan kata sandi, atau klik kartu akun demo untuk mengisi otomatis.",
    "Setelah berhasil, Anda diarahkan ke dashboard sesuai role.",
    "Menu profil di kanan atas (desktop) atau tombol menu (mobile) berisi Keluar. Logout dicatat di audit log.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.2 Registrasi akun baru", 2);
  for (const step of [
    "Dari halaman login klik Daftar akun, lalu isi nama, NIK 16 digit, email, no HP, dan kata sandi.",
    "Tidak ada pilihan role saat mendaftar: akun dibuat dengan role awal Staf Umum dan status menunggu persetujuan.",
    "Admin Kearsipan menerima notifikasi dan menyetujui/menolak lewat menu Pengguna.",
    "Setelah disetujui, pengguna dapat masuk. Role hanya dapat diubah Admin dari halaman edit pengguna.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.3 Dashboard", 2);
  ctx = drawLines(ctx, "Setiap role melihat dashboard berbeda. Semua angka dibaca langsung dari database (bukan data statis): total dokumen, arsip fisik, menunggu verifikasi, dipinjam, mendekati kedaluwarsa, integritas, aktivitas terbaru, dan grafik kategori.");
  ctx = drawLines(ctx, "Untuk Hukum & Bisnis: jumlah kontrak/izin, H-90/H-30/lewat tempo, Revenue at Risk, dan daftar kontrak prioritas. Untuk Staf Umum: dokumen yang dapat diakses, unggahan sendiri, pengajuan pinjam, dan notifikasi terbaru.");

  ctx = heading(ctx, "4.3 Arsip digital", 2);
  for (const step of [
    "Buka Arsip Digital. Gunakan kotak pencarian (nomor, judul, atau teks OCR) dan filter kategori/divisi/kerahasiaan/status/masa berlaku.",
    "Klik Unggah dokumen, tarik/letakkan berkas PDF/JPG/PNG. OCR berjalan di browser; tunggu sampai selesai atau pilih Lewati OCR.",
    "Periksa dan koreksi metadata hasil OCR (nomor, judul, kategori, tanggal, nilai, kerahasiaan), lalu Simpan dokumen.",
    "Dokumen tersimpan sebagai Draft dengan checksum SHA-256. Buka detail untuk pratinjau, unduh, edit metadata, tambah versi, atau ajukan verifikasi.",
    "Verifikasi ulang checksum (Admin) membandingkan byte berkas dengan catatan aslinya; hasil VALID/INVALID masuk audit log.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.4 Versi dokumen", 2);
  for (const step of [
    "Dari detail dokumen, klik Tambah versi.",
    "Pilih berkas baru (PDF/JPG/PNG) dan isi catatan perubahan, lalu Simpan versi baru.",
    "Versi baru menjadi aktif; versi lama tetap dapat dibuka/diunduh, dibandingkan, atau dipulihkan menjadi versi aktif dari tabel Riwayat versi.",
    "Setiap versi punya checksum sendiri, sehingga perubahan isi dapat dibuktikan.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.5 Persetujuan dokumen", 2);
  for (const step of [
    "Pengunggah/pemilik draf mengajukan verifikasi dari detail dokumen (tombol Ajukan verifikasi).",
    "Admin membuka Persetujuan, memilih Setujui/Tolak, menulis catatan, lalu Simpan keputusan.",
    "Jika disetujui, status menjadi Disetujui. Admin lalu menetapkan Arsip resmi dari detail dokumen.",
    "Dokumen yang ditolak kembali ke status Ditolak dan dapat diajukan ulang setelah diperbaiki.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.6 Arsip fisik dan lokasi", 2);
  for (const step of [
    "Admin menyiapkan lokasi di menu Lokasi Penyimpanan: Gedung, lalu Ruangan, Lemari, Rak, dan Boks (boks punya kapasitas).",
    "Buka Arsip Fisik, klik Daftarkan arsip, pilih dokumen yang belum punya arsip fisik, boks, kondisi, dan penanggung jawab.",
    "Sistem membuat kode ARS-tahun-urutan dan QR Code otomatis.",
    "Detail arsip menampilkan lokasi berjenjang, riwayat perpindahan, riwayat peminjaman, serta form kelola (kondisi, status, boks, penanggung jawab).",
    "Pindahkan boks atau ubah kondisi/status bila perlu; seluruh perubahan tercatat di audit log.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.7 QR Code, label, dan scan", 2);
  for (const step of [
    "Di detail arsip fisik, klik Label QR untuk membuka label siap cetak, lalu Cetak label.",
    "QR berisi tautan http://host/scan/kode. Scan dengan kamera ponsel (satu jaringan), atau buka /scan dan masukkan kode.",
    "Halaman scan memeriksa kewenangan Anda sebelum membuka detail; QR milik dokumen terlarang akan ditolak.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.8 Peminjaman dokumen asli", 2);
  for (const step of [
    "Dari detail arsip fisik atau menu Peminjaman, klik Ajukan peminjaman.",
    "Pilih dokumen asli, rentang tanggal (maksimal 31 hari), dan tulis alasan (min. 10 karakter).",
    "Admin menerima notifikasi lalu menyetujui/menolak dengan catatan.",
    "Setelah disetujui, Admin mencatat serah terima dan batas pengembalian; status arsip menjadi Dipinjam.",
    "Saat dikembalikan, Admin memilih kondisi dokumen. Status arsip kembali Tersimpan (kondisi Baik) atau Rusak.",
    "Pemohon dapat membatalkan selama dokumen belum diserahkan; Admin/Manager dapat memperpanjang batas pengembalian.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.9 Monitoring kontrak & Revenue at Risk", 2);
  for (const step of [
    "Buka Monitoring Kontrak (Admin dan Divisi Hukum).",
    "Filter bucket (H-90, H-30, lewat tempo, diperpanjang, dalam proses) atau status tindak lanjut.",
    "Ubah tindak lanjut per baris: Belum ditindaklanjuti, Dalam proses, Menunggu persetujuan, Berhasil diperpanjang, Tidak diperpanjang.",
    "Admin dapat menjalankan Periksa ulang sekarang; bucket dan notifikasi diperbarui dari tanggal berlaku.",
    "Contract Exposure = nilai kontrak yang mendekati tempo. Revenue at Risk = hanya yang belum ditindaklanjuti tuntas. Keduanya bukan prediksi kerugian.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.10 Laporan dan ekspor", 2);
  for (const step of [
    "Buka Laporan, pilih jenis laporan di panel kiri (seluruh arsip, digital, fisik, kategori, lokasi, peminjaman, pengembalian, kedaluwarsa, revenue at risk, audit log).",
    "Pratinjau 15 baris pertama tampil di tabel; seluruh baris ikut diekspor.",
    "Klik Ekspor PDF untuk PDF siap cetak, atau Excel (CSV) untuk dibuka di Excel/LibreOffice.",
    "Setiap ekspor tercatat di audit log. Laporan audit log hanya untuk Admin.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.11 Asisten Arsip", 2);
  for (const step of [
    "Klik maskot arsip di kanan bawah dashboard untuk membuka popup chat asisten, lalu tulis pertanyaan (mis. kontrak sewa lahan).",
    "Hasil diberi peringkat dari judul, nomor dokumen, dan teks OCR sesuai kewenangan role Anda.",
    "Tanpa konfigurasi AI, halaman menampilkan kutipan dan tautan dokumen sumber.",
    "Untuk jawaban AI, isi OLLAMA_URL atau AI_CHAT_URL + AI_CHAT_KEY di .env; jawaban selalu meminta rujukan dan tetap perlu diperiksa.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.12 Notifikasi", 2);
  ctx = drawLines(ctx, "Menu Notifikasi menampilkan pemberitahuan kedaluwarsa, pengajuan/approval peminjaman, pengingat pengembalian, dokumen menunggu verifikasi, dan perubahan dokumen. Gunakan filter Semua/Belum dibaca dan tombol tandai dibaca.");

  ctx = heading(ctx, "4.13 Manajemen pengguna (Admin)", 2);
  for (const step of [
    "Menu Pengguna menampilkan daftar akun; klik Tambah pengguna untuk akun baru (nama, email, kata sandi awal, role, divisi).",
    "Klik akun untuk mengubah nama, role, divisi, status aktif, atau mereset kata sandi.",
    "Admin tidak dapat mengubah role/menonaktifkan akunnya sendiri, dan sistem menolak menonaktifkan Admin Kearsipan aktif terakhir.",
    "Akun tidak dihapus permanen; penonaktifan menghentikan akses berikutnya karena sesi dibaca ulang dari database.",
  ]) ctx = bullet(ctx, step);

  ctx = heading(ctx, "4.14 Audit log (Admin)", 2);
  ctx = drawLines(ctx, "Menu Audit Log menampilkan entri terbaru dengan filter aksi/kata kunci dan status verifikasi rantai hash. Status Valid berarti seluruh entri cocok dengan hash dan HMAC-nya. Baris yang rusak akan ditandai.");

  ctx = heading(ctx, "4.15 Backup & Data (Admin)", 2);
  for (const step of [
    "Buka Pengguna/Backup & Data dari sidebar bagian Sistem.",
    "Klik Buat backup sekarang untuk mengenkripsi metadata database (AES-256-GCM) dan menyimpannya di server.",
    "Unduh file backup terenkripsi dari tabel riwayat, atau klik Unduh data JSON untuk ekspor yang dapat dibaca.",
    "File dokumen (PDF/gambar) tidak termasuk backup database; salin folder storage/documents secara terpisah.",
    "Untuk memulihkan, unggah file .json.enc atau .json pada kartu Impor: data digabung tanpa duplikasi dan audit log lama tidak ditimpa.",
    "Melihat isi file terenkripsi: npm run backup:decrypt -- storage/backups/<file>.json.enc",
    "Simpan kunci BACKUP_KEY/AUTH_SECRET dengan aman - tanpa kunci, backup terenkripsi tidak dapat dibuka.",
  ]) ctx = bullet(ctx, step);

  // ------------------------------- KEAMANAN -------------------------------
  ctx = heading(ctx, "5. Deployment & Konfigurasi");
  ctx = drawLines(
    ctx,
    "Aplikasi ini membutuhkan Node.js, MySQL, dan penyimpanan file. GitHub hanya menyimpan kode; aplikasi harus dijalankan di server atau platform hosting.",
    { size: 9.5 },
  );

  ctx = heading(ctx, "5.1 Environment variable", 2);
  for (const env of [
    "DATABASE_URL - wajib, harus berawalan mysql:// (bukan postgres://).",
    "AUTH_SECRET - wajib, minimal 32 karakter, untuk menandatangani sesi login.",
    "AUDIT_HMAC_KEY - wajib, minimal 32 karakter, untuk tanda tangan audit log. Jangan diubah setelah ada data.",
    "BACKUP_KEY - opsional; kunci enkripsi backup (fallback AUTH_SECRET).",
    "STORAGE_ROOT - folder penyimpanan file dokumen (default ./storage).",
  ]) {
    ctx = bullet(ctx, env);
  }

  ctx = heading(ctx, "5.2 Menjalankan di VPS", 2);
  for (const step of [
    "Pasang Node.js 20+, MySQL, lalu clone repository dari GitHub.",
    "npm ci, isi .env, lalu npx prisma migrate deploy dan npm run db:seed.",
    "npm run build lalu npm start di belakang Nginx/Caddy dengan HTTPS.",
    "Batasi akses MySQL ke localhost dan buat user database khusus (bukan root).",
    "Jadwalkan npm run notifications:run dan npm run monitoring:run bila diperlukan.",
  ]) {
    ctx = bullet(ctx, step);
  }

  ctx = heading(ctx, "5.3 Catatan Vercel dan platform serverless", 2);
  for (const note of [
    "DATABASE_URL harus URL MySQL yang bisa diakses publik; database lokal 127.0.0.1 tidak bisa dijangkau.",
    "Filesystem Vercel bersifat sementara: file unggahan, pratinjau, dan backup akan hilang kecuali memakai object storage.",
    "Integrasi Postgres (POSTGRES_URL dsb.) tidak kompatibel - aplikasi ini MySQL.",
    "Platform PaaS lain (Railway, Render, Fly.io) dengan volume persisten lebih cocok tanpa VPS.",
  ]) {
    ctx = bullet(ctx, note);
  }

  ctx = heading(ctx, "6. Pertanyaan Umum");
  ctx = kv(ctx, "Login gagal di hosting?", "Periksa DATABASE_URL (awalan mysql://), pastikan database dapat diakses dari internet, dan migrasi sudah dijalankan.");
  ctx = kv(ctx, "Dokumen hilang setelah deploy?", "Penyimpanan serverless tidak permanen; pindahkan file ke object storage atau gunakan VPS/volume.");
  ctx = kv(ctx, "Bagaimana membuka backup?", "npm run backup:decrypt -- storage/backups/<file>.json.enc");
  ctx = kv(ctx, "OCR tidak berjalan?", "Pemakaian pertama butuh internet untuk data bahasa ind+eng; gunakan tombol Lewati OCR bila offline.");
  ctx = kv(ctx, "Kenapa angka di dashboard berubah setelah memilih periode?", "Filter periode membatasi KPI berbasis kejadian; metrik kondisi saat ini diberi label (saat ini).");
  ctx = kv(ctx, "Apakah dokumen digital menggantikan aslinya?", "Tidak. Arsip fisik asli tetap bukti hukum utama.");

  ctx = heading(ctx, "7. Keamanan & Batasan yang Perlu Diketahui");

  for (const item of [
    "Kata sandi di-hash bcrypt; sesi berupa JWT HS256 di cookie httpOnly berumur 8 jam; role dan status akun dibaca ulang dari database pada setiap permintaan.",
    "Hak akses diperiksa di server (halaman, query, dan route berkas), bukan hanya menyembunyikan menu.",
    "Berkas hanya disajikan lewat route terproteksi; setiap pratinjau/unduhan/penolakan dicatat di audit log.",
    "Hash chain audit bersifat tamper-evident, bukan tamper-proof. Jaga AUDIT_HMAC_KEY di server.",
    "OCR tidak 100% akurat (maksimal 10 halaman pertama) dan hasilnya selalu dapat dikoreksi manual.",
    "Watermark dokumen Rahasia tampil sebagai overlay UI, dan dibakar ke dalam PDF saat diunduh (bukan DRM; screenshot tetap mungkin).",
    "Dokumen digital adalah salinan kerja - arsip fisik asli tetap bukti hukum utama.",
    "Berkas disimpan tidak terenkripsi di folder storage pada prototipe ini; untuk produksi gunakan disk terenkripsi/object storage.",
    "Rate limiting login, pemindaian antivirus, dan CSP lengkap dijadwalkan pada tahap hardening.",
  ]) {
    ctx = bullet(ctx, item);
  }

  // ------------------------------ TROUBLESHOOT ------------------------------
  ctx = heading(ctx, "8. Troubleshooting Singkat");
  ctx = kv(ctx, "P1001:", "MySQL belum berjalan atau port salah. Nyalakan MySQL dan periksa DATABASE_URL.");
  ctx = kv(ctx, "AUTH_SECRET:", "Harus minimal 32 karakter. Restart npm run dev setelah mengubah .env.");
  ctx = kv(ctx, "Halaman error:", "Pastikan migrasi dan seed sudah dijalankan (npm run db:seed).");
  ctx = kv(ctx, "PDF kosong:", "Pastikan public/pdf.worker.min.mjs ada (npm install menjalankan postinstall).");
  ctx = kv(ctx, "OCR menggantung:", "Pemakaian pertama butuh internet untuk data bahasa ind+eng; gunakan Lewati OCR bila offline.");
  ctx = kv(ctx, "Scan QR 404:", "Kode tidak terdaftar, arsip dihapus, atau di luar kewenangan role Anda.");
  ctx = kv(ctx, "Unggahan ditolak:", "Maksimal 15 MB dan harus PDF/JPG/PNG asli (diperiksa dari isi berkas).");

  ctx.y -= 8;
  ctx = drawLines(
    ctx,
    "SIER-Vault - dibangun bertahap (Tahap 1-5), setiap tahap diuji sebelum lanjut. Dokumentasi arsitektur lengkap ada di docs/ARSITEKTUR.md dan README.md.",
    { size: 8.5, color: MUTED },
  );

  // ------------------------------- FOOTER -------------------------------
  const pages = pdf.getPages();
  pages.forEach((page, index) => {
    if (index === 0) return;
    page.drawText("SIER-Vault - Panduan Program & Penggunaan", {
      x: MARGIN,
      y: 28,
      size: 7.5,
      font,
      color: MUTED,
    });
    const label = `Halaman ${index + 1} dari ${pages.length}`;
    page.drawText(label, {
      x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(label, 7.5),
      y: 28,
      size: 7.5,
      font,
      color: MUTED,
    });
  });

  const bytes = await pdf.save();
  const target = path.resolve(process.cwd(), "docs", "Panduan-SIER-Vault.pdf");
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  console.log(`Panduan dibuat: ${target} (${pages.length} halaman, ${(bytes.length / 1024).toFixed(1)} KB)`);
}

main().catch((error) => {
  console.error("Gagal membuat panduan:", error);
  process.exitCode = 1;
});
