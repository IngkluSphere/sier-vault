/**
 * Verifikasi rantai audit log.
 * Jalankan: npm run audit:verify
 *
 * Exit code 0 = rantai utuh, 1 = ditemukan baris yang tidak konsisten.
 */

import { PrismaClient } from "@prisma/client";
import { verifyAuditChain } from "../src/lib/security/audit-chain";

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.auditLog.findMany({ orderBy: { id: "asc" } });
  const result = verifyAuditChain(rows);

  if (rows.length === 0) {
    console.log("Belum ada audit log untuk diverifikasi.");
    return;
  }

  console.log(`Total entri   : ${result.total}`);
  console.log(`Diperiksa     : ${result.checked}`);

  if (result.valid) {
    console.log("Status        : VALID — seluruh rantai hash & HMAC konsisten.");
    return;
  }

  console.error("Status        : TIDAK VALID");
  console.error(`Baris rusak   : id=${result.brokenAtId}`);
  console.error(`Alasan        : ${result.reason}`);
  process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error("Verifikasi gagal dijalankan:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
