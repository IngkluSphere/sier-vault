import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

/**
 * Kriptografi backup SIER-Vault (murni, tanpa server-only) agar dapat dipakai
 * baik oleh aplikasi maupun script CLI.
 *
 * Format: "SIERBKP1" + IV(12) + TAG(16) + ciphertext (AES-256-GCM).
 */

export const BACKUP_MAGIC = "SIERBKP1";

export function backupKey(): Buffer {
  const secret = process.env.BACKUP_KEY ?? process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("BACKUP_KEY (atau AUTH_SECRET) belum diatur minimal 16 karakter.");
  }
  return scryptSync(secret, "sier-vault-backup-v1", 32);
}

export function encryptBackup(plaintext: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", backupKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from(BACKUP_MAGIC, "utf8"), iv, tag, encrypted]);
}

export function decryptBackup(file: Buffer): Buffer {
  const header = file.subarray(0, 8).toString("utf8");
  if (header !== BACKUP_MAGIC) throw new Error("Berkas bukan backup SIER-Vault.");
  const iv = file.subarray(8, 20);
  const tag = file.subarray(20, 36);
  const data = file.subarray(36);
  const decipher = createDecipheriv("aes-256-gcm", backupKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}
