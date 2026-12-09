/**
 * Pemeriksaan monitoring kontrak untuk dijalankan berkala (cron / Task Scheduler).
 * Jalankan: npm run monitoring:run
 *
 * Menghitung ulang bucket H-90/H-30/lewat tempo, exposure, dan revenue at risk.
 * Notifikasi & audit log dibuat lewat halaman Monitoring (aksi Admin) agar
 * memiliki konteks pelaku; script ini dapat dijadwalkan untuk memperbarui data.
 */
import { PrismaClient } from "@prisma/client";
import { computeAtRisk, computeBucket } from "../src/lib/services/monitoring";

const prisma = new PrismaClient();

async function main() {
  const records = await prisma.contractMonitoring.findMany({
    include: {
      document: { select: { docNumber: true, validUntil: true, contractValue: true } },
    },
  });

  let changed = 0;
  const counts: Record<string, number> = {};

  for (const record of records) {
    const bucket = computeBucket(record.document.validUntil, record.followUpStatus);
    const atRisk = computeAtRisk(bucket, record.followUpStatus, record.document.contractValue !== null);
    counts[bucket] = (counts[bucket] ?? 0) + 1;
    if (bucket !== record.bucket) changed += 1;

    await prisma.contractMonitoring.update({
      where: { id: record.id },
      data: {
        bucket,
        isRevenueAtRisk: atRisk,
        exposureValue: record.document.contractValue ?? 0,
        lastCheckedAt: new Date(),
        nextCheckAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
  }

  console.log(`Monitoring diperiksa: ${records.length} dokumen, ${changed} bucket berubah.`);
  console.log("Distribusi bucket:", counts);
}

main()
  .catch((error) => {
    console.error("Monitoring gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
