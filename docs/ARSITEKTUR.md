# Arsitektur SIER-Vault

Dokumen ini merangkum Tahap 1–5: keputusan arsitektur, model data, hak akses, alur arsip digital/OCR, versi & persetujuan, arsip fisik/QR, peminjaman, monitoring kontrak, laporan, dan rancangan UI.

---

## 1. Pemisahan lapisan

```
app/(app)/*/page.tsx          Server Component — ambil sesi, panggil service, render
app/api/documents/upload      Route Handler — validasi multipart + transaksi upload
app/api/files/[versionId]     Route Handler — streaming file terproteksi
lib/actions/*.ts              Server Action — validasi Zod → service → revalidate
lib/services/*.ts             Aturan bisnis, RBAC, audit, transaksi, penomoran arsip/pinjam
lib/storage/*.ts              Simpan/baca file, magic bytes, anti path traversal
lib/ocr/*.ts                  Ekstraksi metadata (murni) + runner browser Tesseract/PDF.js
lib/qr.ts                     Pembuatan QR label (server)
lib/reports.ts                Definisi laporan, ekspor PDF (pdf-lib) & CSV
prisma/schema.prisma          Sumber kebenaran struktur data
```

Aturan:

- Komponen **tidak** mengimpor `prisma` langsung.
- Setiap server action memanggil `requireUser()` dan memeriksa permission sebelum menulis.
- Setiap query daftar dokumen memakai `documentScopeFor(user)`.
- Setiap aksi sensitif memanggil `writeAuditLog()`.
- File tidak pernah disajikan langsung dari `storage/`; akses hanya lewat route yang memeriksa sesi + RBAC.

---

## 2. Model data (ERD ringkas)

```
companies 1─n divisions 1─n users
users 1─n documents (uploader / pic / deleter)

document_categories 1─n documents
documents 1─n document_versions 1─1 document_hashes
documents 1─n document_metadata
documents 1─n approval_workflows 1─n approval_histories
documents 1─1 contract_monitoring
documents 1─1 physical_archives

companies 1─n archive_buildings 1─n archive_rooms
 1─n archive_cabinets 1─n archive_shelves 1─n archive_boxes 1─n physical_archives

physical_archives 1─n document_movements
physical_archives 1─n borrow_requests 1─1 borrow_records

users 1─n notifications
users 1─n audit_logs (actor)
qr_codes (polimorfik: entity_type + entity_id)
job_queue (antrean OCR / cron, fallback tanpa Redis)
backup_records
```

### Tabel

`roles`, `companies`, `divisions`, `users`, `document_categories`, `documents`,
`document_versions`, `document_metadata`, `document_hashes`, `archive_buildings`,
`archive_rooms`, `archive_cabinets`, `archive_shelves`, `archive_boxes`,
`physical_archives`, `qr_codes`, `document_movements`, `borrow_requests`,
`borrow_records`, `approval_workflows`, `approval_histories`,
`contract_monitoring`, `notifications`, `audit_logs`, `backup_records`, `job_queue`.

### Prinsip data

| Prinsip | Implementasi |
|---|---|
| File tidak masuk DB | `document_versions.file_path` + `size_bytes` + `checksum_sha256` |
| Riwayat tidak hilang | `document_versions` tidak pernah ditimpa; `is_current` menandai versi aktif |
| Soft delete | `documents.deleted_at`, `physical_archives.deleted_at`, `archive_boxes.deleted_at` |
| Fisik ≠ digital | `physical_archives` adalah tabel terpisah dengan `document_id` unik dan status sendiri |
| Integritas | `document_hashes` menyimpan SHA-256 + HMAC per versi |
| Audit | `audit_logs` append-only: `prev_hash` → `entry_hash`, ditandatangani HMAC |
| Monitoring | `contract_monitoring.bucket` (H90/H30/OVERDUE/RENEWED/IN_PROGRESS/NONE) |

### Index penting

- `documents(valid_until)`, `documents(category_id, status)`, `documents(division_id, confidentiality)`
- `audit_logs(created_at)`, `audit_logs(actor_id, created_at)`
- `notifications(user_id, is_read)`
- `contract_monitoring(bucket)`, `contract_monitoring(next_check_at)`

---

## 3. Hak akses

### Matriks aksi

| Aksi | Admin Kearsipan | Manager | Hukum & Bisnis | Staf Umum |
|---|---|---|---|---|
| Lihat dokumen Publik/Internal | ✅ | ✅ | ✅ | ✅ |
| Lihat metadata Terbatas/Rahasia | ✅ | ✅ | ✅ | Terbatas saja |
| Buka file Terbatas | ✅ | hanya divisi sendiri | hanya divisi sendiri | ❌ |
| Lihat/buka file Rahasia | ✅ | hanya divisi sendiri | hanya divisi sendiri | ❌ |
| Upload | semua kategori | semua kategori | Kontrak, Izin, Sertifikat, Legal | SOP, Operasional, Lainnya |
| Edit metadata | ✅ | divisi sendiri | divisi sendiri | draf sendiri |
| Hapus (soft) | ✅ | ❌ | ❌ | ❌ |
| Verifikasi / approval | ✅ | ✅ | ❌ | ❌ |
| Kelola arsip fisik | ✅ | ✅ | ❌ | ❌ |
| Kelola lokasi penyimpanan | ✅ | ❌ | ❌ | ❌ |
| Setujui / serah terima peminjaman | ✅ | ✅ | ❌ | ❌ |
| Ajukan peminjaman | ✅ | ✅ | ✅ | ✅ |
| Monitoring & Revenue at Risk | ✅ | ✅ | ✅ | ❌ |
| Audit log | ✅ | ✅ | ❌ | ❌ |
| Kelola pengguna & backup | ✅ | ❌ | ❌ | ❌ |

### Implementasi

- `src/lib/auth/roles.ts` — permission map, `can()`, `visibleLevels()`, `canAccessFile()`, `canUploadCategory()`, `canSetConfidentiality()`, `canEditDocument()`.
- `src/lib/auth/session.ts` — `requireUser()`, `requireRole()` (redirect ke `/forbidden`).
- `src/lib/services/document-access.ts` — `documentScopeFor()` menghasilkan `Prisma.DocumentWhereInput`.
- `src/app/api/documents/upload/route.ts` — menolak kategori/kerahasiaan di luar kewenangan role.
- `src/app/api/files/[versionId]/route.ts` — memeriksa `canAccessFile()` sebelum mengirim byte file.
- `src/middleware.ts` — menolak request tanpa cookie sesi valid.

Pemeriksaan terjadi **di server**; sidebar hanya menyembunyikan tautan sebagai kenyamanan UI.

---

## 4. Keamanan

### Autentikasi

- bcrypt (cost 10) untuk kata sandi.
- JWT HS256 (`jose`) di cookie `httpOnly`; payload: id, nama, email, role, divisi.
- Umur sesi 8 jam; user dibaca ulang dari database setiap request sehingga penonaktifan akun langsung berlaku.

### Integritas file

```
checksum = SHA-256(bytes file)
signature = HMAC-SHA256(checksum, AUDIT_HMAC_KEY)
```

Verifikasi ulang: hitung SHA-256 file saat ini, bandingkan dengan `document_hashes.hash_sha256`.
Jika berbeda → `INVALID` (file berubah di luar sistem).

### Alur unggah & OCR (Tahap 2)

```
Pilih file (PDF/JPG/PNG, ≤ 15 MB)
   │  validasi tipe + ukuran di browser (UX)
   ▼
PDF.js render 10 halaman pertama → Tesseract.js (ind+eng) di browser
   │  hasil: teks + confidence per halaman
   ▼
Ekstraksi regex (nomor, judul, kategori, tanggal, nilai) → saran + confidence
   ▼
Form verifikasi (pengguna wajib koreksi) → POST multipart
   ▼
Route /api/documents/upload
   ├─ sesi + role + kategori + kerahasiaan + divisi + PIC + unique docNumber
   ├─ baca buffer → deteksi MIME dari magic bytes (bukan Content-Type)
   ├─ simpan file ke storage/documents/YYYY/MM/… (path disanitasi)
   └─ transaksi: document + version + hash + metadata OCR + audit DOCUMENT_CREATED
         │ jika transaksi gagal → file yang sudah ditulis dihapus
         ▼
Redirect ke /documents/[id] (status DRAFT)
```

Catatan:

- OCR **selalu** berupa saran. Confidence < 100% bukan jaminan; form tetap dapat dikoreksi.
- Hanya 10 halaman pertama diproses; berkas asli tidak dipotong.
- Pemrosesan pertama mengunduh data bahasa dari CDN. Tidak ada isi dokumen yang dikirim ke layanan OCR pihak ketiga.
- Versi baru belum dapat diunggah dari UI; struktur `document_versions` sudah mendukung dan detail menampilkan riwayat.

### Akses file & watermark

- `/api/files/[versionId]` mengembalikan `inline` untuk pratinjau dan `attachment` bila `?download=1`.
- `Cache-Control: private, no-store` + `X-Content-Type-Options: nosniff`.
- Dokumen `RAHASIA` memakai overlay watermark berisi nomor dokumen dan email pembuka. Ini pencegah kebocoran visual, **bukan DRM**.
- Setiap pratinjau/unduhan menulis `DOCUMENT_PREVIEWED` / `DOCUMENT_DOWNLOADED`; penolakan menulis `DOCUMENT_ACCESS_DENIED`.

### Lokasi arsip & QR (Tahap 3)

```
Hierarki: Gedung → Ruangan → Lemari → Rak → Boks → Arsip fisik → Dokumen
```

- CRUD lokasi hanya untuk Admin (`requireRole(["ADMIN_KEARSIPAN"])`), divalidasi Zod dan dijaga foreign key.
- Penghapusan ditolak bila masih ada isi; boks kosong di-soft delete bila pernah berisi arsip (menjaga FK), atau hard delete bila benar-benar kosong.
- Kapasitas boks diperiksa di server saat registrasi/pemindahan arsip.
- QR (`lib/qr.ts`) berisi `<baseUrl>/scan/<kode>`; `baseUrl` diambil dari header request.
- `/scan/[code]` mencari `qr_codes`, lalu memeriksa `documentScopeFor(user)` sebelum redirect ke halaman arsip/dokumen. QR bocor tidak otomatis membuka dokumen terlarang.

### Peminjaman (Tahap 3)

```
SUBMITTED → APPROVED → HANDED_OVER → RETURNED
     └────────→ REJECTED          (kapan saja) CANCELLED (sebelum serah terima)
```

- Satu arsip fisik hanya boleh punya satu pengajuan aktif.
- Pengajuan: semua role; hanya arsip berstatus `STORED` dan dokumen yang dapat diakses pemohon.
- Keputusan, serah terima, dan pengembalian: Admin Kearsipan.
- Serah terima membuat `borrow_records` dan mengubah `physical_archives.availability` menjadi `BORROWED`.
- Pengembalian mencatat kondisi; arsip kembali `STORED` bila baik, atau `DAMAGED`.
- Status `OVERDUE` ditampilkan dari perbandingan `due_at` dengan waktu sekarang; `overdue_flag` disimpan saat pengembalian.
- Setiap transisi menulis audit log dan notifikasi ke admin/pemohon.

### Versi dokumen & approval (Tahap 4)

- `POST /api/documents/[id]/versions` menyimpan berkas baru, menonaktifkan `is_current` lama, membuat versi + hash baru, dan menulis audit `DOCUMENT_VERSION_ADDED` dalam satu transaksi.
- Versi lama tidak pernah ditimpa; unduhan versi lama melewati route berkas yang sama.
- Alur approval memakai `approval_workflows` + `approval_histories`:
  `DRAFT → PENDING_VERIFICATION → APPROVED → ARCHIVED` (atau `REJECTED`).
- Keputusan Admin menyimpan `decided_by`, `decided_at`, `decision_note`, mengubah status dokumen, dan mengirim notifikasi ke pengunggah.
- Verifikasi checksum ulang membaca byte berkas dari storage, menghitung SHA-256, membandingkan dengan `document_versions.checksum_sha256`, lalu menyimpan `document_hashes.verify_status` + audit `HASH_VERIFIED`.

### Monitoring & laporan (Tahap 5)

```
valid_until + follow_up  →  bucket (H90/H30/OVERDUE/RENEWED/IN_PROGRESS/NONE)
bucket + follow_up + nilai → is_revenue_at_risk
```

- `lib/services/monitoring.ts` memuat aturan bucket murni (dipakai UI dan script cron).
- Contract Exposure = total nilai pada bucket H90/H30/OVERDUE.
- Revenue at Risk = subset yang belum ditindaklanjuti tuntas (bukan prediksi kerugian).
- `scripts/run-monitoring.ts` (`npm run monitoring:run`) untuk penjadwalan harian; halaman Monitoring juga bisa menjalankan pemeriksaan manual dan mengirim notifikasi.
- Laporan dibangun dari query Prisma yang sama dengan halaman; ekspor PDF memakai `pdf-lib`, ekspor Excel memakai CSV ber-BOM.

### Audit log

```
entry_hash(n) = SHA-256( entry_hash(n-1) + "|" + canonicalJson(entry_n) )
hmac(n)       = HMAC-SHA256( entry_hash(n), AUDIT_HMAC_KEY )
```

- `canonicalJson` mengurutkan key agar hash stabil.
- `npm run audit:verify` memeriksa ulang seluruh rantai dan melaporkan baris pertama yang rusak.
- Aplikasi tidak menyediakan operasi update/delete pada `audit_logs`.

**Batasan:** tamper-evident, bukan tamper-proof. Kunci HMAC harus berada di server, dan idealnya role database aplikasi tidak memiliki hak `DELETE` pada tabel ini.

### Yang belum diterapkan (dijadwalkan)

- Rate limiting login & lockout.
- Pemindaian antivirus/malware untuk berkas unggahan.
- Enkripsi at-rest untuk filesystem/object storage.
- Watermark *burn-in* pada file unduhan (overlay UI saat ini).
- OCR otomatis untuk versi baru.
- Approval multi-level.
- Backup terenkripsi otomatis.
- CSP & security headers lengkap.

---

## 5. UI/UX

### Design token

| Token | Nilai |
|---|---|
| Navy utama | `#0a1f44` (navy-900) |
| Navy sekunder | `#12294f`, `#1b3a66` |
| Aksen biru | `#0ea5e9` |
| Aksen teal | `#14b8a6` |
| Latar | `#f7f9fc` |
| Permukaan | `#ffffff` |
| Garis | `#e2e8f0` |
| Teks | `#0f172a` |
| Muted | `#64748b` |
| Sukses / Peringatan / Bahaya | `#16a34a` / `#d97706` / `#dc2626` |
| Font | Plus Jakarta Sans (judul) + Inter (isi) |
| Radius | kartu 14px, input/tombol 10px |

### Layout responsif

| Lebar | Perilaku |
|---|---|
| ≥1280px | Sidebar 264px tetap, grid konten lebar penuh (maks 1400px) |
| 768–1279px | Sidebar tetap; pencarian topbar tampil; tabel dapat di-scroll horizontal |
| <768px | Sidebar menjadi drawer, bottom navigation 4 item, tombol/target sentuh ≥44px, padding konten 16px |

### Halaman Tahap 1–5

- `/login` — panel brand + form + akun demo.
- `/dashboard` — tiga varian sesuai role, semua data dari database.
- `/documents` — daftar + pencarian (termasuk teks OCR) + filter + pagination.
- `/documents/upload` — dropzone → progres OCR → form verifikasi metadata → simpan.
- `/documents/[id]` — pratinjau terproteksi, watermark Rahasia, metadata, OCR, riwayat versi, integritas, arsip fisik, jejak audit.
- `/documents/[id]/edit` — edit metadata dengan batas role/divisi/pemilik draf.
- `/physical` + `/physical/register` + `/physical/[id]` — daftar arsip asli, registrasi ke boks, detail lokasi/riwayat/QR/form kelola.
- `/label/[id]` — label QR siap cetak tanpa shell aplikasi.
- `/locations` — pengelola hierarki lokasi (Admin) dengan validasi isi dan kapasitas.
- `/borrowings` + `/borrowings/new` + `/borrowings/[id]` — daftar (scoped per role), pengajuan, keputusan, serah terima, pengembalian.
- `/documents/[id]/versions/new` — unggah versi baru tanpa menimpa versi lama.
- `/approvals` — antrian verifikasi, keputusan setuju/tolak dengan catatan.
- `/audit-logs` — daftar audit berfilter + verifikasi hash chain.
- `/monitoring` — bucket masa berlaku, tindak lanjut, exposure vs revenue at risk.
- `/reports` — 10 laporan dengan pratinjau dan ekspor PDF/CSV.
- `/scan` + `/scan/[code]` — masukkan kode atau resolusi QR dengan cek kewenangan.
- `/settings/users`, `/settings/users/new`, `/settings/users/[id]` — manajemen akun (Admin).
- `/settings/backup` — backup terenkripsi, unduh data JSON, riwayat backup (Admin).
- `/register` — pendaftaran mandiri (publik): akun menunggu persetujuan Admin, role awal Staf Umum.
- Widget maskot asisten (kanan bawah dashboard) — pencarian relevan + jawaban AI opsional (RAG) dengan rujukan dokumen, lewat `POST /api/assistant`.
- `/notifications` — filter semua/belum dibaca, aksi tandai dibaca.
- `/forbidden` — penjelasan penolakan akses server.
- Panduan penggunaan PDF: `docs/Panduan-SIER-Vault.pdf` (`npm run docs:guidebook`).

---

## 6. Antrean & background job

Tabel `job_queue` sudah tersedia sebagai fallback tanpa Redis:

```
type: "OCR" | "EXPIRY_SCAN" | "NOTIFICATION_FANOUT" | ...
status: QUEUED → RUNNING → DONE / FAILED
```

Pada Tahap 2–5, job runner (`scripts/worker.ts`) memproses antrean ini. Jika Redis tersedia dan dibutuhkan, adapter BullMQ dapat ditambahkan tanpa mengubah interface service.

Untuk MVP, OCR dijalankan **di browser** (Tesseract.js + PDF.js) agar tidak memerlukan binary native di Windows; hasil teks dan confidence dikirim ke server untuk parsing regex dan penyimpanan.
