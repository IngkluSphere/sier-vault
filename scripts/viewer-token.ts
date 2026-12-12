/**
 * Membuat token akses viewer 3D untuk satu kode arsip.
 * Jalankan: npm run viewer:token -- ARS-A2-BOKS-01-001
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createViewerToken, viewerUrlFor } from "../src/lib/services/viewer-token";

function loadEnv() {
  try {
    const content = readFileSync(path.resolve(process.cwd(), ".env"), "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const index = trimmed.indexOf("=");
      const key = trimmed.slice(0, index).trim();
      const value = trimmed
        .slice(index + 1)
        .trim()
        .replace(/^"(.*)"$/, "$1");
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    // .env tidak wajib bila variabel sudah di-set di environment.
  }
}

loadEnv();

const code = (process.argv[2] ?? "").trim();

if (!code) {
  console.error("Pemakaian: npm run viewer:token -- ARS-A2-BOKS-01-001");
  process.exitCode = 1;
} else {
  const token = createViewerToken(code);
  const url = viewerUrlFor(code, token);
  console.log("Kode  :", code);
  console.log("Token :", token);
  console.log("URL   :", url ?? "(ARCHIVE_VIEWER_URL belum diatur di .env)");
}
