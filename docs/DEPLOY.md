# Deploy SIER-Vault ke VPS Ubuntu 24.04

Panduan dari VPS kosong sampai aplikasi online dengan HTTPS.
Perkiraan kebutuhan: 1 vCPU, **2 GB RAM** (1 GB bisa dengan swap 2 GB + build di lokal), 20 GB disk.

---

## 0. Masuk ke VPS

```bash
ssh root@IP_VPS
adduser deploy && usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy   # salin kunci SSH (opsional)
su - deploy
```

Bila RAM hanya 1 GB, tambahkan swap dulu:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 1. Paket dasar

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y nginx mysql-server git ufw
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
node -v && npm -v
```

Aktifkan firewall:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 2. Database

```bash
sudo mysql
```

```sql
CREATE DATABASE sier_vault CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'sier'@'localhost' IDENTIFIED BY 'SANDI_KUAT_ANDA';
GRANT ALL PRIVILEGES ON sier_vault.* TO 'sier'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

## 3. Ambil kode

```bash
sudo mkdir -p /var/www && sudo chown deploy:deploy /var/www
cd /var/www
git clone https://github.com/USERNAME/sier-vault.git
cd sier-vault
npm ci
```

## 4. Environment

```bash
cp .env.example .env
nano .env
```

Isi minimal:

```env
DATABASE_URL="mysql://sier:SANDI_KUAT_ANDA@127.0.0.1:3306/sier_vault"
AUTH_SECRET="<32+ karakter acak>"
AUDIT_HMAC_KEY="<32+ karakter acak>"
BACKUP_KEY="<32+ karakter acak>"
STORAGE_ROOT="./storage"
NEXT_PUBLIC_APP_NAME="SIER-Vault"
ARCHIVE_VIEW_TOKEN="<token layanan viewer 3D>"
VIEWER_TOKEN_SECRET="<32+ karakter acak>"
ARCHIVE_VIEWER_URL="http://IP_ATAU_DOMAIN:4173"
```

Buat nilai acak: `openssl rand -hex 32`.

## 5. Migrasi & data

```bash
npx prisma migrate deploy
npm run db:seed      # data demo; jangan dijalankan bila ingin data kosong
mkdir -p storage/documents storage/backups storage/temp storage/qr
```

## 6. Build & jalankan

```bash
npm run build
pm2 start npm --name sier-vault -- start
pm2 save && pm2 startup     # ikuti perintah yang dicetak
```

Uji: `curl -I http://127.0.0.1:3000/login` → HTTP 200.

## 7. Nginx & HTTPS

```bash
sudo nano /etc/nginx/sites-available/sier-vault
```

```nginx
server {
    listen 80;
    server_name arsip.domainanda.id;

    client_max_body_size 30m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/sier-vault /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d arsip.domainanda.id
```

Header `X-Forwarded-Proto` penting: aplikasi memakainya untuk memasang cookie sesi `secure` saat HTTPS.

## 8. Viewer 3D (opsional)

```bash
sudo mkdir -p /opt && sudo chown deploy:deploy /opt
cd /opt
git clone https://github.com/USERNAME/sier-vault-3d.git
cd sier-vault-3d
PORT=4173 ARCHIVE_VIEW_TOKEN="<sama dengan .env utama>" pm2 start server.js --name sier-vault-3d
pm2 save
```

- Tambahkan subdomain (mis. `3d.domainanda.id`) atau biarkan diakses lewat `IP:4173` (buka port 4173 di firewall VPS bila perlu).
- Set `ARCHIVE_VIEWER_URL` di `.env` aplikasi utama ke alamat viewer, lalu restart: `pm2 restart sier-vault`.
- Buka port 4173 di `ufw` hanya bila ingin diakses langsung tanpa Nginx.

## 9. Checklist setelah online

- Login dengan akun demo lalu **segera nonaktifkan/ganti akun demo** (Admin → Pengguna).
- Buat backup dari **Backup & Data** setelah data asli masuk.
- Jadwalkan cron untuk pengingat dan monitoring:

```bash
crontab -e
```

```cron
0 * * * * cd /var/www/sier-vault && /usr/bin/npm run notifications:run >> storage/reminders.log 2>&1
15 6 * * * cd /var/www/sier-vault && /usr/bin/npm run monitoring:run >> storage/monitoring.log 2>&1
```

## 10. Update aplikasi

```bash
cd /var/www/sier-vault
git pull
npm ci
npx prisma migrate deploy
npm run build
pm2 reload sier-vault
```

Atau pakai `deploy/deploy.sh` (lihat komentar di dalamnya).

## Pemecahan masalah

| Gejala | Penyebab umum |
|---|---|
| `P1001: Can't reach database` | MySQL mati / `DATABASE_URL` salah |
| Login berhasil lalu kembali ke login | Cookie `secure` diakses lewat HTTP tanpa proxy `X-Forwarded-Proto` |
| 502 Bad Gateway di Nginx | Proses PM2 mati - cek `pm2 logs sier-vault` |
| Build gagal "heap out of memory" | RAM kecil: tambah swap atau build di lokal lalu unggah `.next` |
| File dokumen hilang setelah deploy | Folder `storage/` tidak dipertahankan / tidak writable |
