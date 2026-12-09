import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { GENESIS_HASH } from "@/lib/security/hash";
import { buildAuditEntry } from "@/lib/security/audit-chain";

export type AuditInput = {
  actorId?: string | null;
  actorLabel?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  description?: string | null;
  metadata?: Prisma.InputJsonValue | null;
  ipAddress?: string | null;
  userAgent?: string | null;
};

function isRetryable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2034" || error.code === "P2010";
  }
  return error instanceof Error && /deadlock|write conflict/i.test(error.message);
}

/**
 * Menulis satu entri audit log yang terhubung ke entri sebelumnya.
 *
 * Serialisasi: penulis mengunci baris `audit_chain_lock` (record lock tetap)
 * sampai transaksi commit, lalu membaca baris audit terakhir dengan locking
 * read. Ini mencegah dua request memakai prev_hash yang sama sekaligus
 * menghindari deadlock gap-lock pada INSERT.
 *
 * Catatan kejujuran teknis: rantai ini tamper-EVIDENT, bukan tamper-proof.
 * Penyerang dengan akses tulis database DAN kunci AUDIT_HMAC_KEY dapat
 * merekonstruksi rantai (lihat README bagian Hardening).
 */
export async function writeAuditLog(
  input: AuditInput,
  tx?: Prisma.TransactionClient,
): Promise<{ id: number }> {
  if (tx) return appendAuditEntry(tx, input);

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction((transaction) => appendAuditEntry(transaction, input));
    } catch (error) {
      if (attempt >= 3 || !isRetryable(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
}

async function appendAuditEntry(
  db: Prisma.TransactionClient,
  input: AuditInput,
): Promise<{ id: number }> {
  // Kunci antrean audit (baris tunggal, exact primary key = record lock).
  await db.$queryRaw`SELECT id FROM audit_chain_lock WHERE id = 1 FOR UPDATE`;

  // Locking read: selalu melihat entri terakhir yang sudah commit.
  const lastRows = await db.$queryRaw<{ entry_hash: string }[]>`
    SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1 FOR UPDATE
  `;
  const last = lastRows[0];

  const createdAt = new Date();
  const prevHash = last?.entry_hash ?? GENESIS_HASH;

  const { entryHash, hmacSignature } = buildAuditEntry({
    prevHash,
    actorId: input.actorId ?? null,
    actorLabel: input.actorLabel ?? null,
    action: input.action,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    description: input.description ?? null,
    metadata: input.metadata ?? null,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null,
    createdAt,
  });

  const created = await db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      actorLabel: input.actorLabel ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      description: input.description ?? null,
      metadata: input.metadata ?? undefined,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      prevHash,
      entryHash,
      hmacSignature,
      createdAt,
    },
    select: { id: true },
  });

  return created;
}
