// Konfigurasi PM2: aplikasi utama (dan viewer 3D opsional).
// Jalankan dari /var/www/sier-vault: pm2 start deploy/ecosystem.config.cjs
module.exports = {
  apps: [
    {
      name: "sier-vault",
      cwd: "/var/www/sier-vault",
      script: "npm",
      args: "start",
      env: { NODE_ENV: "production", PORT: 3000 },
      max_memory_restart: "420M",
      autorestart: true,
    },
    {
      name: "sier-vault-3d",
      cwd: "/opt/sier-vault-3d",
      script: "server.js",
      env: {
        PORT: 4173,
        // Isi dengan token yang sama dari .env aplikasi utama.
        ARCHIVE_VIEW_TOKEN: "",
        MAIN_APP_URL: "http://127.0.0.1:3000",
      },
      max_memory_restart: "160M",
      autorestart: true,
    },
  ],
};
