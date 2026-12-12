# SIER-Vault

**Sistem Manajemen Arsip & Pengaman Aset Legal Cerdas** — prototipe demonstrasi Surabaya Innovathon 2026.

Mengelola **dokumen digital** (file, versi, checksum, OCR) dan **dokumen fisik asli** (lokasi boks, QR, peminjaman) dalam satu sistem, dengan RBAC, audit log ber-hash-chain, dan monitoring kontrak.

> Semua data di aplikasi ini adalah **ilustrasi**. Tidak ada data perusahaan nyata.

---

## Status: Tahap 5 selesai

Yang **sudah berfungsi** dan terhubung ke database:

| Fitur | Keterangan |
|---|---|
| Login / logout | Session JWT httpOnly (8 jam), bcrypt, audit log untuk login sukses & gagal |
| RBAC di server | `requireUser`, `requireRole`, filter kewenangan dokumen, validasi kategori/kerahasiaan saat unggah |
| Dashboard per role | Admin, Hukum & Bisnis, Staf Umum — semua angka dari query Prisma |
| Arsip digital | Daftar, pencarian (nomor/judul/teks OCR), filter kategori/divisi/kerahasiaan/status/masa berlaku, pagination |
| Unggah dokumen | Drag & drop PDF/JPG/PNG ≤ 15 MB, validasi magic bytes, transaksi database + penyimpanan file |
| OCR & auto-tagging | Tesseract.js di browser, PDF.js merender halaman, ekstraksi nomor/judul/kategori/tanggal/nilai dengan confidence score |
| Verifikasi metadata | Form hasil OCR dapat dikoreksi manual sebelum disimpan; status awal `DRAFT` |
| Pratinjau & unduh | Route Handler terproteksi, audit `DOCUMENT_PREVIEWED`/`DOCUMENT_DOWNLOADED`, watermark overlay untuk Rahasia |
| Detail dokumen | Metadata, hasil OCR, riwayat versi, checksum SHA-256 + HMAC, jejak audit, lokasi arsip fisik, PIC |
| Edit metadata | Dibatasi role/divisi/pemilik draf; perubahan + audit dalam satu transaksi |
| Hapus dokumen | Soft delete khusus Admin, tercatat di audit log; berkas fisik tidak dimusnahkan |
| Versi dokumen | Unggah versi baru (versi lama tidak ditimpa), versi aktif per dokumen, unduh versi lama sesuai kewenangan |
| Approval workflow | Ajukan verifikasi → setujui/tolak dengan catatan → tetapkan arsip resmi; riwayat keputusan tersimpan |
| Verifikasi integritas UI | Hitung ulang SHA-256 dari berkas di penyimpanan, tampilkan VALID/INVALID, simpan & audit hasilnya |
| Manajemen pengguna | CRUD akun (tanpa hapus permanen), role/divisi, aktif/nonaktif, reset kata sandi, guard admin terakhir |
| Registrasi mandiri | Form di halaman login (NIK, email, no HP), akun NONAKTIF menunggu persetujuan Admin; role awal Staf Umum dan hanya Admin yang dapat mengubahnya |
| Role & RBAC | 4 role: Admin Kearsipan, Manager, Divisi Hukum & Bisnis, Staf Umum — diperiksa di server |
| Arsip fisik | Daftar/filter arsip asli, registrasi ke boks, detail lokasi, kondisi, status keberadaan, penanggung jawab, riwayat perpindahan |
| Lokasi penyimpanan | Hierarki Gedung → Ruangan → Lemari → Rak → Boks (CRUD Admin, validasi isi, kapasitas boks) |
| QR Code arsip | QR otomatis per arsip, halaman label siap cetak, resolusi scan `/scan/[code]` dengan cek kewenangan |
| Peminjaman | Ajukan → setujui/tolak → serah terima → pengembalian dengan verifikasi kondisi; notifikasi dan audit tiap langkah |
| Monitoring kontrak | Bucket H-90/H-30/lewat tempo/diperpanjang/dalam proses, tindak lanjut, Contract Exposure vs Revenue at Risk, pemeriksaan terjadwal |
| Laporan & ekspor | 10 jenis laporan (arsip, digital, fisik, kategori, lokasi, pinjam, kembali, kedaluwarsa, revenue at risk, audit) dengan ekspor PDF dan Excel (CSV) |
| Audit log UI | Daftar berfilter, verifikasi hash chain real-time, penanda baris rusak |
| Notifikasi | Daftar, filter belum dibaca, tandai dibaca, tandai semua |
| Audit log | Append-only, `prev_hash` + `entry_hash` + HMAC, verifikasi via CLI |
| Skema database | 26 tabel, relasi, index, enum, soft delete |
| Seed data | 4 akun, 27 dokumen + PDF asli, 20 arsip fisik, peminjaman, monitoring, notifikasi |
| Backup & data | Backup metadata DB terenkripsi AES-256-GCM, unduh backup, ekspor data JSON, riwayat backup (Admin) |
| Asisten Arsip | Pencarian relevan (TF-IDF) atas judul/nomor/OCR sesuai kewenangan, kutipan ber-highlight, jawaban AI opsional (Ollama/API) dengan rujukan |
| Panduan PDF | `docs/Panduan-SIER-Vault.pdf` (deskripsi program + tata cara penggunaan) |

Modul Tahap 6 (pengujian menyeluruh, hardening, persiapan demo) masih berjalan bertahap.

---

## Prasyarat

- **Node.js 20 atau 22 LTS** — https://nodejs.org (pilih LTS, centang "Add to PATH")
- **XAMPP** (MySQL/MariaDB) atau Laragon, sudah berjalan
- **VS Code**
- Git (opsional)

Verifikasi di PowerShell:

```powershell
node -v
npm -v
```

---

## Instalasi (Windows + VS Code)

### 1. Buka project

```powershell
cd D:\Git\sier-vault
code .
```

### 2. Nyalakan MySQL

XAMPP Control Panel → **Start** pada MySQL. Pastikan port `3306` tidak bentrok.

### 3. Buat database

Lewat phpMyAdmin (`http://localhost/phpmyadmin`) → tab SQL:

```sql
CREATE DATABASE sier_vault
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
```

Atau lewat terminal:

```powershell
D:\Xampp\mysql\bin\mysql.exe -u root -e "CREATE DATABASE IF NOT EXISTS sier_vault CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

### 4. Install dependency

```powershell
npm install
```

`npm install` juga menjalankan `postinstall` yang menyalin worker PDF.js ke
`public/pdf.worker.min.mjs`. Jika file itu hilang, jalankan ulang `npm install`
atau `node scripts/copy-pdf-worker.mjs`.

### 5. Siapkan environment

File `.env` sudah ada untuk development. Jika ingin membuat ulang:

```powershell
copy .env.example .env
```

Buat dua kunci acak, lalu tempel ke `AUTH_SECRET` dan `AUDIT_HMAC_KEY`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```dotenv
DATABASE_URL="mysql://root:@127.0.0.1:3306/sier_vault"
AUTH_SECRET="<hasil-random-1>"
AUDIT_HMAC_KEY="<hasil-random-2>"
STORAGE_ROOT="./storage"
```

> Jika MySQL root Anda memakai password: `mysql://root:PASSWORD@127.0.0.1:3306/sier_vault`
> Karakter khusus pada password harus di-URL-encode (mis. `@` → `%40`).

### 6. Migrasi database

Folder `prisma/migrations` sudah disertakan, jadi cukup:

```powershell
npx prisma migrate dev
```

Jika ingin membuat migrasi baru dari nol:

```powershell
npx prisma migrate dev --name init
```

Alternatif cepat tanpa riwayat migrasi (khusus development):

```powershell
npm run db:push
```

### 7. Isi data demo

```powershell
npm run db:seed
```

Perintah ini menghapus data domain lama lalu membuat ulang 27 dokumen, PDF contoh di `storage/documents/seed/`, arsip fisik, peminjaman, dan audit log.

### 8. Jalankan

```powershell
npm run dev
```

Buka **http://localhost:3000**

---

## Cara memakai fitur Tahap 2

### Unggah & OCR

1. Masuk sebagai Admin, Hukum, atau Staf.
2. Buka **Arsip Digital → Unggah dokumen**.
3. Tarik/letakkan PDF, JPG, atau PNG (maks. **15 MB**).
4. OCR berjalan **di browser** memakai Tesseract.js. PDF dirender dulu oleh
   PDF.js menjadi gambar per halaman.
5. Tunggu hasil OCR, lalu **periksa dan koreksi** nomor dokumen, judul,
   kategori, tanggal, nilai kontrak, dan kerahasiaan.
6. Simpan. Dokumen masuk sebagai `DRAFT`; verifikasi/approval dijadwalkan pada
   tahap Persetujuan.

Catatan jujur:

- OCR **tidak 100% akurat**. Angka, nama pihak, dan tanggal sering salah pada
  pindaian miring/resolusi rendah. Selalu bandingkan dengan berkas asli.
- Hanya **10 halaman pertama** yang diproses OCR. Berkas asli tetap utuh.
- Pemakaian OCR pertama mengunduh data bahasa `ind+eng` dari CDN, jadi butuh
  internet. Setelah tersimpan di cache browser, pemakaian berikutnya lebih cepat.
- OCR dapat dilewati; metadata tetap dapat diisi manual.
- Dokumen digital adalah salinan kerja. **Arsip fisik asli tetap bukti hukum utama.**

### Pencarian & akses berkas

- Pencarian menjangkau nomor dokumen, judul, dan teks hasil OCR.
- Filter: kategori, divisi, kerahasiaan, status, dan masa berlaku.
- Pratinjau/unduh melewati route `/api/files/[versionId]` yang memeriksa role,
  divisi, dan tingkat kerahasiaan pada setiap permintaan.
- Dokumen `RAHASIA` menampilkan watermark overlay berisi nomor dokumen dan email
  pembuka; saat **diunduh dalam bentuk PDF**, watermark dibakar ke setiap halaman.
  Ini tetap **bukan DRM** - screenshot masih mungkin.
- Setiap pratinjau/unduhan dan penolakan akses dicatat di audit log.

### Registrasi mandiri

1. Dari halaman login klik **Daftar akun** (`/register`).
2. Isi nama, NIK (16 digit), email, no HP, dan kata sandi. Tidak ada pilihan role.
3. Akun dibuat nonaktif dengan status **menunggu persetujuan**; Admin Kearsipan menerima notifikasi.
4. Admin membuka **Pengguna** → bagian "Pendaftaran menunggu persetujuan" → **Setujui** atau **Tolak**.
5. Setelah disetujui, pengguna dapat masuk. Role (awalnya Staf Umum) hanya dapat diubah Admin lewat halaman edit pengguna.

### Manajemen pengguna (Admin)

- **Pengguna** di sidebar → tambah/edit akun, ubah role/divisi, aktif/nonaktif,
  reset kata sandi.
- Admin tidak dapat mengubah role atau menonaktifkan akunnya sendiri.
- Sistem menolak menonaktifkan/mengubah role **Admin Kearsipan aktif terakhir**.

---

## Cara memakai fitur Tahap 3

### Lokasi penyimpanan (Admin)

1. Masuk sebagai Admin → **Lokasi Penyimpanan**.
2. Tambahkan **Gedung**, lalu **Ruangan** di dalamnya, **Lemari**, **Rak**, dan **Boks**.
3. Setiap boks punya kapasitas; indikator terisi/penuh tampil di kartu boks.
4. Hapus hanya boleh dari level terdalam: gedung berisi ruangan akan ditolak
   server dengan pesan jelas. Semua perubahan tercatat di audit log.

### Arsip fisik

1. **Arsip Fisik → Daftarkan arsip** → pilih dokumen yang belum punya arsip
   fisik, boks, kondisi, dan penanggung jawab.
2. Sistem membuat kode `ARS-<tahun>-<urutan>` dan QR Code otomatis.
3. Halaman detail menampilkan lokasi berjenjang, riwayat perpindahan, riwayat
   peminjaman, serta form kelola (kondisi, status, boks, penanggung jawab).
4. Tombol **Label QR** membuka label siap cetak (tanpa sidebar).

### QR Code & scan

- QR berisi tautan `http://<host>/scan/<kode>`.
- Scan dengan kamera ponsel (satu jaringan) atau buka **/scan** dan masukkan kode.
- Resolusi memeriksa kewenangan Anda: QR dokumen Rahasia milik divisi lain akan
  ditolak untuk Staf Umum, bukan dibuka.

### Peminjaman

1. Dari detail arsip fisik (atau **Peminjaman → Ajukan**) pilih dokumen asli,
   rentang tanggal (maks. 31 hari), dan alasan.
2. Admin Kearsipan menerima notifikasi → **Setujui/Tolak** dengan catatan.
3. Setelah disetujui, Admin mencatat **serah terima** (batas pengembalian).
   Status arsip fisik berubah menjadi **Dipinjam**.
4. Saat kembali, Admin memeriksa **kondisi dokumen** → status arsip kembali
   **Tersimpan** (atau **Rusak** bila kondisi tidak baik).
5. Pemohon dapat membatalkan selama belum diserahkan.

---

## Cara memakai fitur Tahap 4 & 5

### Versi dokumen & persetujuan

1. Buka detail dokumen → **Tambah versi** untuk mengunggah revisi (berkas lama tetap tersimpan).
2. Klik **Ajukan verifikasi** untuk masuk antrian Admin.
3. Admin membuka **Persetujuan** → pilih Setujui/Tolak + catatan → simpan keputusan.
4. Jika disetujui, Admin menekan **Tetapkan arsip resmi** di detail dokumen.
5. Tombol **Verifikasi ulang checksum** menghitung SHA-256 berkas di penyimpanan dan membandingkannya dengan catatan asli.

### Monitoring kontrak (Admin & Hukum)

- **Monitoring Kontrak** menampilkan bucket H-90/H-30/lewat tempo, nilai exposure, dan Revenue at Risk.
- Ubah tindak lanjut per baris; Admin dapat menjalankan **Periksa ulang sekarang**.
- Untuk penjadwalan harian: `npm run monitoring:run` (cron / Task Scheduler).

### Laporan

- **Laporan** → pilih jenis → pratinjau → **Ekspor PDF** atau **Excel (CSV)**.
- Laporan Audit Log khusus Admin.
- Setiap ekspor tercatat di audit log.

### Asisten Arsip

- Di dashboard, klik **maskot arsip di kanan bawah** untuk membuka popup chat asisten.
- Tulis pertanyaan biasa (mis. "kontrak sewa lahan").
- Hasil diberi peringkat dari judul, nomor dokumen, dan teks OCR - hanya dokumen yang boleh Anda akses.
- Tanpa konfigurasi AI, halaman menampilkan kutipan + tautan dokumen sumber (mode pencarian).
- Jawaban generatif aktif bila `.env` berisi `OLLAMA_URL` (+ `OLLAMA_MODEL`) atau `AI_CHAT_URL` + `AI_CHAT_KEY` (+ `AI_CHAT_MODEL`). Jawaban selalu diminta menyertakan rujukan, dan peringatan "periksa sumbernya" tetap tampil.
- Kutipan OCR untuk berkas yang tidak boleh dibuka role Anda disembunyikan.

### Backup & Data (Admin)

- **Pengguna → Backup & Data** (sidebar Sistem).
- **Buat backup sekarang**: metadata seluruh tabel dienkripsi AES-256-GCM dan disimpan di `storage/backups`, tercatat di `backup_records` + audit log.
- **Unduh data JSON**: ekspor data domain yang dapat dibaca (tanpa hash kata sandi), juga tercatat di audit log.
- Riwayat backup menampilkan ukuran, checksum, dan tombol unduh file terenkripsi.
- **Impor/pulihkan** menerima `.json.enc` atau `.json`: data digabung tanpa duplikasi (baris yang sudah ada dilewati), audit log lama tidak ditimpa, dan seluruh impor berjalan dalam satu transaksi.
- Melihat isi backup terenkripsi: `npm run backup:decrypt -- storage/backups/<file>.json.enc` (menghasilkan `.json` di folder yang sama).
- File dokumen (PDF/gambar) **tidak** ikut dalam backup database; salin folder `storage/documents` terpisah.

### Panduan PDF

```powershell
npm run docs:guidebook
```

Menghasilkan `docs/Panduan-SIER-Vault.pdf` (deskripsi program + tata cara penggunaan).

---

## Akun demo

Kata sandi semua akun: **`SierVault#2026`**

| Role | Email | Kewenangan utama |
|---|---|---|
| Admin Kearsipan | `admin@sier-vault.test` | Semua dokumen, verifikasi, peminjaman, audit log, pengguna |
| Manager | `manager@sier-vault.test` | Arsip, persetujuan, arsip fisik, peminjaman, monitoring, audit (tanpa kelola pengguna/lokasi) |
| Hukum & Bisnis | `hukum@sier-vault.test` | Kontrak/izin, monitoring, Revenue at Risk, pengajuan pinjam |
| Staf Umum | `staf@sier-vault.test` | Dokumen Internal/Publik, pengajuan pinjam, status pengajuan |
| Staf Teknik | `teknik@sier-vault.test` | Akun tambahan untuk menguji batas divisi |

Di halaman login tersedia tombol isi otomatis untuk empat akun utama.

---

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server development |
| `npm run build` | Build produksi |
| `npm start` | Jalankan hasil build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run db:migrate` | `prisma migrate dev` |
| `npm run db:deploy` | Terapkan migrasi yang ada (tanpa shadow DB) |
| `npm run db:push` | Sinkronkan schema tanpa migrasi |
| `npm run db:seed` | Seed ulang data demo |
| `npm run db:studio` | Prisma Studio |
| `npm run db:reset` | Reset database + migrasi + seed |
| `npm run audit:verify` | Verifikasi rantai audit log |

---

## Struktur folder

```
sier-vault/
├─ prisma/
│  ├─ schema.prisma          # 26 tabel + enum + index
│  ├─ migrations/            # SQL migration
│  └─ seed.ts                # data demo + PDF contoh
├─ scripts/
│  ├─ copy-pdf-worker.mjs    # postinstall: salin worker PDF.js ke public/
│  ├─ verify-audit-chain.ts  # verifikasi hash chain
│  ├─ run-monitoring.ts      # pemeriksaan monitoring kontrak (cron)
│  └─ generate-guidebook.ts  # pembuat PDF panduan
├─ storage/                  # file dokumen (bukan di database)
│  ├─ documents/seed/        # PDF hasil seed
│  ├─ qr/
│  └─ temp/
├─ public/
│  └─ pdf.worker.min.mjs     # worker PDF.js (hasil postinstall)
├─ src/
│  ├─ app/
│  │  ├─ login/              # halaman masuk + server action
│  │  ├─ label/[id]/         # label QR siap cetak (tanpa shell)
│  │  ├─ (app)/              # shell dashboard (sidebar, topbar, mobile nav)
│  │  │  ├─ dashboard/
│  │  │  ├─ documents/       # daftar, unggah, detail, edit, versi baru (Tahap 2/4)
│  │  │  ├─ approvals/       # antrian verifikasi & keputusan (Tahap 4)
│  │  │  ├─ audit-logs/      # audit log UI + verifikasi rantai (Tahap 4)
│  │  │  ├─ physical/        # daftar, registrasi, detail arsip fisik (Tahap 3)
│  │  │  ├─ locations/       # hierarki lokasi penyimpanan (Tahap 3)
│  │  │  ├─ borrowings/      # daftar, ajukan, detail/alur pinjam (Tahap 3)
│  │  │  ├─ monitoring/      # monitoring kontrak & revenue at risk (Tahap 5)
│  │  │  ├─ reports/         # 10 laporan + ekspor (Tahap 5)
│  │  │  ├─ scan/            # entri & resolusi kode QR
│  │  │  ├─ notifications/   # sudah berfungsi
│  │  │  ├─ settings/users/  # manajemen pengguna (Tahap 2)
│  │  │  └─ ...
│  │  └─ api/
│  │     ├─ documents/upload/route.ts          # upload multipart + transaksi
│  │     ├─ documents/[id]/versions/route.ts   # unggah versi baru
│  │     ├─ files/[versionId]/route.ts         # streaming terproteksi
│  │     └─ reports/export/route.ts            # ekspor PDF/CSV
│  ├─ components/
│  │  ├─ ui/                 # komponen dasar gaya shadcn/ui
│  │  ├─ layout/             # sidebar, topbar, mobile nav, app shell
│  │  ├─ dashboard/          # dashboard per role
│  │  ├─ documents/          # upload wizard, versi baru, watermark, dialog hapus
│  │  ├─ locations/          # pengelola hierarki lokasi
│  │  ├─ physical/           # dialog hapus, tombol cetak label
│  │  ├─ charts/             # Recharts
│  │  └─ shared/             # StatCard, PageHeader, ModulePreview, EmptyState
│  ├─ lib/
│  │  ├─ auth/               # token, session, password, roles & permission
│  │  ├─ actions/            # server actions (auth, dokumen, pengguna, lokasi, arsip fisik, peminjaman)
│  │  ├─ ocr/                # ekstraksi regex + runner Tesseract/PDF.js (browser)
│  │  ├─ storage/            # simpan/baca file, magic bytes, anti path traversal
│  │  ├─ services/           # audit log, document access scope, penomoran, bucket monitoring
│  │  ├─ security/           # sha256, HMAC, audit chain
│  │  ├─ validations/        # Zod (dokumen, pengguna, auth, lokasi, arsip fisik, peminjaman)
│  │  ├─ qr.ts               # pembuatan QR label (server)
│  │  ├─ reports.ts          # definisi 10 laporan + ekspor PDF/CSV
│  │  └─ utils/              # format Rupiah/tanggal/ukuran, label, cn, request context
│  ├─ middleware.ts          # guard route
│  └─ types/
├─ .env.example
└─ package.json
```

---

## Arsitektur singkat

```
Browser (desktop/mobile)
   │
   ├─ Server Component → lib/services → Prisma → MySQL
   ├─ Server Action    → validasi Zod → service (RBAC + audit) → Prisma
   └─ Route Handler    → upload / streaming file (cek sesi + RBAC + audit)

OCR & PDF.js        → berjalan di browser (Tesseract.js + PDF.js)
File dokumen        → /storage (filesystem), DB hanya path + ukuran + SHA-256
```

Aturan yang dipakai konsisten:

1. **Tidak ada akses Prisma dari komponen.** Semua query lewat server component atau service.
2. **RBAC diperiksa di server.** `requireRole()` untuk halaman, `documentScopeFor()` untuk query dokumen, `can()` untuk aksi.
3. **Setiap aksi sensitif menulis audit log.** Login, logout, unggah, edit, hapus, pratinjau, unduh, akses ditolak, dan perubahan pengguna.
4. **Soft delete** untuk dokumen dan arsip; query default menyaring `deletedAt: null`.
5. **Berkas tidak pernah disajikan langsung dari `/storage`.** Akses hanya lewat route yang memeriksa sesi dan kewenangan.

Detail ERD dan matriks hak akses: [`docs/ARSITEKTUR.md`](docs/ARSITEKTUR.md).

---

## Keamanan: apa yang benar-benar diterapkan

**Sudah ada:**

- Password hashing **bcrypt** (cost 10), hash tidak pernah dikirim ke client.
- Session **JWT HS256** di cookie `httpOnly`, `sameSite=lax`, `secure` di produksi, umur 8 jam.
- Verifikasi sesi berlapis: middleware (edge) + pembacaan ulang user dari DB pada setiap request.
- Role & status akun diperiksa ulang dari database, bukan hanya dari isi token.
- **RBAC di server** pada halaman dan query (bukan sekadar menyembunyikan menu).
- **SHA-256** untuk checksum file, **HMAC-SHA256** untuk tanda tangan hash, **hash chain** (`prev_hash` → `entry_hash`) untuk audit log.
- Audit log tidak pernah di-update oleh aplikasi; verifikasi tersedia lewat `npm run audit:verify`.
- Validasi input dengan Zod pada server action **dan** route upload.
- Upload dibatasi **15 MB**, hanya PDF/JPG/PNG, dan tipe sebenarnya diverifikasi lewat **magic bytes** (bukan hanya `Content-Type` browser).
- Path file disanitasi dan dicek agar tidak keluar dari `STORAGE_ROOT` (anti path traversal).
- Berkas hanya disajikan lewat `/api/files/[versionId]` yang memeriksa sesi, role, divisi, dan tingkat kerahasiaan pada setiap permintaan.
- Setiap pratinjau/unduhan/penolakan akses menulis audit log.
- `poweredByHeader: false`.

**Batasan yang harus disebut jujur:**

- Hash chain bersifat **tamper-evident**, bukan tamper-proof. Jika penyerang punya akses tulis DB **dan** `AUDIT_HMAC_KEY`, rantai bisa direkonstruksi. Simpan kunci di server/secret manager.
- Penulisan audit log berjalan dalam transaksi singkat; pada trafik sangat tinggi perlu lock/queue agar tidak ada dua entri dengan `prev_hash` sama.
- OCR Tesseract **tidak 100% akurat**; selalu ada langkah verifikasi manual dan confidence score. Hanya 10 halaman pertama yang diproses.
- OCR pertama memerlukan internet untuk mengunduh data bahasa `ind+eng`. Setelah itu di-cache browser.
- Watermark pratinjau adalah **overlay UI**, bukan DRM; screenshot masih mungkin. Untuk PDF, watermark ikut dibakar saat unduhan; untuk gambar belum.
- File disimpan **tidak terenkripsi** di filesystem lokal (`storage/`). Untuk produksi, gunakan disk terenkripsi atau object storage dengan enkripsi at-rest.
- Belum ada pemindaian antivirus/malware pada berkas yang diunggah.
- Rate limiting login belum ada (dijadwalkan Tahap 6 bersama hardening).
- Unggah versi baru belum menjalankan OCR otomatis; teks OCR hanya terisi pada unggahan awal (dapat ditambah pada tahap berikutnya).
- Approval masih satu tingkat keputusan Admin, bukan alur multi-level.
- "Excel" diekspor sebagai CSV (dibuka langsung di Excel/LibreOffice), bukan `.xlsx` asli.
- PDF laporan dinormalisasi ke karakter ASCII aman; simbol khusus dapat diganti tanda `?`.
- Cron monitoring berupa script yang perlu dijadwalkan sendiri (`npm run monitoring:run`), belum ada scheduler bawaan.
- Penomoran arsip fisik dan pengajuan pinjam memakai pola urut per tahun; pada trafik benar-benar bersamaan, unique constraint dapat menolak satu permintaan dan pengguna diminta mencoba lagi.
- QR hanya berisi tautan; tidak ada tanda tangan kriptografis pada QR. Kewenangan tetap diperiksa saat halaman dibuka.
- Kamera ponsel dipakai lewat aplikasi kamera bawaan (bukan API kamera browser), jadi cukup buka QR dengan kamera biasa.
- Scan QR dari perangkat lain hanya bekerja bila host aplikasi dapat dijangkau di jaringan yang sama (mis. `http://192.168.x.x:3000`).

---

## Roadmap

| Tahap | Isi | Status |
|---|---|---|
| 1 | Setup, Prisma, auth, RBAC, layout, dashboard, notifikasi, audit dasar | ✅ |
| 2 | Arsip digital, upload, OCR Tesseract.js, auto-tagging, pencarian, manajemen pengguna | ✅ |
| 3 | Arsip fisik, lokasi berjenjang, QR generate/scan, peminjaman & pengembalian | ✅ |
| 4 | Versioning, approval workflow, SHA-256 verify UI, watermark, audit log UI | ✅ |
| 5 | Monitoring kontrak, Revenue at Risk, cron job, laporan PDF/Excel | ✅ |
| 6 | Pengujian, perbaikan bug, optimasi, persiapan demo | 🚧 |

---

## Troubleshooting

**`P1001: Can't reach database server`**
MySQL belum berjalan, atau port bukan 3306. Nyalakan dari XAMPP Control Panel dan periksa `DATABASE_URL`.

**`P1010: User was denied access` / `Access denied for user 'root'`**
Root MySQL punya password. Ubah `DATABASE_URL` menjadi `mysql://root:PASSWORD@127.0.0.1:3306/sier_vault` (URL-encode karakter khusus).

**`AUTH_SECRET belum diatur atau kurang dari 32 karakter`**
Isi `AUTH_SECRET` di `.env` dengan minimal 32 karakter. Restart `npm run dev` setelah mengubah `.env`.

**`AUDIT_HMAC_KEY belum diatur`**
Sama seperti di atas; isi `AUDIT_HMAC_KEY`. Jangan mengubahnya setelah ada data audit, karena semua tanda tangan lama akan dianggap tidak valid.

**MariaDB (XAMPP) menolak migrasi**
Prisma memakai provider `mysql` dan umumnya kompatibel dengan MariaDB 10.4+. Jika mesin migrasi bermasalah, gunakan `npm run db:push` untuk development, atau instal MySQL 8 Community Server.

**Halaman menampilkan "Terjadi kesalahan"**
Jalankan `npm run dev` dan lihat log terminal. Pastikan `npm run db:seed` sudah dijalankan sehingga ada akun untuk login.

**`npm run db:seed` gagal saat menulis PDF**
Pastikan folder `storage/` dapat ditulis dan tidak sedang dibuka aplikasi lain.

**Pratinjau PDF kosong / error worker**
Pastikan `public/pdf.worker.min.mjs` ada. Jika tidak, jalankan `npm install`
atau `node scripts/copy-pdf-worker.mjs`, lalu restart server.

**OCR menggantung di "Menyiapkan mesin OCR…"**
Pemakaian pertama mengunduh data bahasa dari CDN. Periksa koneksi internet dan
konsol browser. Untuk demo offline, gunakan tombol **Lewati OCR** lalu isi
metadata manual.

**Unggah ditolak "melebihi batas 15 MB"**
Batas ini disengaja dan divalidasi di server. Kompres PDF atau pecah berkas.
Jangan mengubah batas hanya di UI — server tetap menolak.

**Kamera QR tidak bisa dibuka di HP**
QR berisi tautan biasa, jadi kamera bawaan HP cukup. Pastikan HP dan komputer server berada di jaringan yang sama dan alamat host (mis. `192.168.101.3:3000`) dapat dibuka dari HP. Untuk demo publik, gunakan tunnel HTTPS (mis. Cloudflare Tunnel).

**Scan QR menampilkan 404**
Kode tidak terdaftar, arsip sudah dihapus, atau dokumen berada di luar kewenangan role Anda. Masuk dengan akun berwenang atau hubungi Admin Kearsipan.

**Peminjaman ditolak "Sudah ada pengajuan aktif"**
Satu arsip fisik hanya boleh punya satu pengajuan aktif. Batalkan pengajuan lama atau tunggu proses selesai.

---

## Lisensi & atribusi

Prototipe akademik/demonstrasi. Ikon dari [Lucide](https://lucide.dev), komponen dasar mengikuti pola [shadcn/ui](https://ui.shadcn.com).
