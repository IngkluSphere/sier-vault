/**
 * Dekripsi file backup SIER-Vault (.json.enc) menjadi JSON yang dapat dibaca.
 * Jalankan: npm run backup:decrypt -- storage/backups/<file>.json.enc
 * Tanpa argumen: memakai backup terbaru di folder backups.
 */
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { decryptBackup } from "../src/lib/security/backup-crypto";

/** Muat .env tanpa menimpa environment yang sudah diisi. */
async function loadEnv(): Promise<void> {
  const file = path.resolve(process.cwd(), ".env");
  let content: string;
  try {
    content = await readFile(file, "utf8");
  } catch {
    return;
  }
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
}

async function latestBackup(): Promise<string> {
  const root = path.resolve(process.cwd(), process.env.STORAGE_ROOT ?? "./storage", "backups");
  const files = (await readdir(root)).filter((name) => name.endsWith(".json.enc")).sort();
  if (files.length === 0) throw new Error(`Tidak ada file .json.enc di ${root}`);
  return path.join(root, files[files.length - 1]);
}

async function main() {
  await loadEnv();

  const target = process.argv[2] ? path.resolve(process.argv[2]) : await latestBackup();
  const encrypted = await readFile(target);
  const plaintext = decryptBackup(encrypted);

  const output = target.endsWith(".enc") ? target.slice(0, -4) : `${target}.json`;
  await writeFile(output, plaintext);

  const parsed = JSON.parse(plaintext.toString("utf8")) as {
    generatedAt?: string;
    data?: Record<string, unknown>;
  };

  console.log(`Backup : ${target}`);
  console.log(`Dibuat : ${parsed.generatedAt ?? "-"}`);
  console.log(`Hasil  : ${output}`);
  if (parsed.data) {
    for (const [key, value] of Object.entries(parsed.data)) {
      if (Array.isArray(value)) console.log(`  - ${key}: ${value.length}`);
    }
  }
}

main().catch((error) => {
  console.error("Gagal membuka backup:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
