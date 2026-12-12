#!/usr/bin/env bash
# Deploy/update SIER-Vault di VPS Ubuntu.
# Pemakaian: ./deploy/deploy.sh
# Prasyarat: pm2 sudah menjalankan aplikasi bernama "sier-vault".
set -euo pipefail

APP_DIR="/var/www/sier-vault"
cd "$APP_DIR"

echo "==> Menarik kode terbaru"
git pull --ff-only

echo "==> Install dependency"
npm ci

echo "==> Migrasi database"
npx prisma migrate deploy

echo "==> Build"
# Di VPS RAM kecil, build bisa kehabisan memori. Pastikan swap aktif
# atau build di komputer lokal lalu unggah folder .next.
npm run build

echo "==> Restart aplikasi"
pm2 reload sier-vault

echo "Selesai. Cek: pm2 status && pm2 logs sier-vault --lines 20"
