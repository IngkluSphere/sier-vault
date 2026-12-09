/**
 * Membuat notifikasi pengingat: peminjaman yang mendekati/melewati jatuh tempo
 * dan kontrak H-30 / lewat tempo. Jalankan berkala (cron / Task Scheduler):
 *
 *   npm run notifications:run
 *
 * Aman dijalankan berulang: notifikasi yang sama untuk entitas yang sama
 * tidak dibuat lagi dalam 24 jam.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const now = new Date();
  const in3Days = new Date(now.getTime() + 3 * 86_400_000);
  const since = new Date(now.getTime() - 24 * 3_600_000);

  let borrowReminders = 0;
  let contractAlerts = 0;

  // 1) Pengingat pengembalian dokumen asli.
  const records = await prisma.borrowRecord.findMany({
    where: { returnedAt: null, dueAt: { lte: in3Days } },
    include: {
      borrowRequest: {
        select: {
          id: true,
          requesterId: true,
          document: { select: { docNumber: true } },
        },
      },
    },
  });

  for (const record of records) {
    const request = record.borrowRequest;
    const existing = await prisma.notification.findFirst({
      where: {
        userId: request.requesterId,
        type: "BORROW_DUE_REMINDER",
        entityId: request.id,
        createdAt: { gte: since },
      },
      select: { id: true },
    });
    if (existing) continue;

    const overdue = record.dueAt.getTime() < now.getTime();
    await prisma.notification.create({
      data: {
        userId: request.requesterId,
        type: "BORROW_DUE_REMINDER",
        title: overdue ? "Peminjaman terlambat dikembalikan" : "Pengingat pengembalian",
        message: `${request.document.docNumber} ${
          overdue ? "sudah melewati" : "akan mencapai"
        } batas pengembalian ${record.dueAt.toLocaleDateString("id-ID")}.`,
        entityType: "BORROW_REQUEST",
        entityId: request.id,
      },
    });
    borrowReminders += 1;
  }

  // 2) Peringatan masa berlaku kontrak/izin.
  const monitored = await prisma.contractMonitoring.findMany({
    where: { bucket: { in: ["H30", "OVERDUE"] }, document: { deletedAt: null } },
    include: {
      document: {
        select: { id: true, docNumber: true, validUntil: true, picUserId: true },
      },
    },
  });

  for (const item of monitored) {
    const type = item.bucket === "OVERDUE" ? "CONTRACT_OVERDUE" : "DOCUMENT_EXPIRING";

    const existing = await prisma.notification.findFirst({
      where: { type, entityId: item.document.id, createdAt: { gte: since } },
      select: { id: true },
    });
    if (existing) continue;

    const recipients = item.document.picUserId
      ? [{ id: item.document.picUserId }]
      : await prisma.user.findMany({
          where: {
            deletedAt: null,
            isActive: true,
            role: { code: { in: ["ADMIN_KEARSIPAN", "MANAGER", "HUKUM_BISNIS"] } },
          },
          select: { id: true },
        });

    if (recipients.length === 0) continue;

    await prisma.notification.createMany({
      data: recipients.map((recipient) => ({
        userId: recipient.id,
        type,
        title:
          item.bucket === "OVERDUE"
            ? `Kontrak lewat tempo: ${item.document.docNumber}`
            : `Kontrak mendekati tempo: ${item.document.docNumber}`,
        message: `Masa berlaku berakhir ${
          item.document.validUntil
            ? item.document.validUntil.toLocaleDateString("id-ID")
            : "-"
        }. Periksa monitoring kontrak.`,
        entityType: "DOCUMENT",
        entityId: item.document.id,
      })),
    });
    contractAlerts += recipients.length;
  }

  console.log(
    `Pengingat dibuat: ${borrowReminders} pinjaman, ${contractAlerts} peringatan kontrak.`,
  );
}

main()
  .catch((error) => {
    console.error("Pembuatan notifikasi gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
