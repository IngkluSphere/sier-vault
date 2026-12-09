import {
  GENESIS_HASH,
  canonicalJson,
  hmacSha256,
  safeEqual,
  sha256,
} from "./hash";

export type AuditEntryInput = {
  prevHash: string;
  actorId: string | null;
  actorLabel: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  description: string | null;
  metadata: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
};

export type AuditEntry = {
  entryHash: string;
  hmacSignature: string;
  payload: string;
};

/**
 * entry_hash = SHA-256(prev_hash + "|" + canonical_payload)
 * hmac_signature = HMAC-SHA256(entry_hash, AUDIT_HMAC_KEY)
 *
 * Menghapus/mengubah satu baris akan memutus rantai semua baris setelahnya,
 * dan tanda tangan HMAC tidak bisa dibuat ulang tanpa kunci server.
 */
export function buildAuditEntry(input: AuditEntryInput): AuditEntry {
  const payload = canonicalJson({
    actorId: input.actorId,
    actorLabel: input.actorLabel,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    description: input.description,
    metadata: input.metadata ?? null,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
    createdAt: input.createdAt.toISOString(),
  });

  const entryHash = sha256(`${input.prevHash}|${payload}`);
  return {
    entryHash,
    hmacSignature: hmacSha256(entryHash),
    payload,
  };
}

export type ChainVerificationResult = {
  valid: boolean;
  total: number;
  checked: number;
  brokenAtId: number | null;
  reason: string | null;
};

type StoredAuditRow = {
  id: number;
  prevHash: string | null;
  entryHash: string;
  hmacSignature: string;
  actorId: string | null;
  actorLabel: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  description: string | null;
  metadata: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
};

/** Verifikasi ulang seluruh rantai audit log. */
export function verifyAuditChain(rows: StoredAuditRow[]): ChainVerificationResult {
  let expectedPrev = GENESIS_HASH;

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if ((row.prevHash ?? GENESIS_HASH) !== expectedPrev) {
      return {
        valid: false,
        total: rows.length,
        checked: index,
        brokenAtId: row.id,
        reason: "prev_hash tidak cocok dengan entry_hash baris sebelumnya",
      };
    }

    const recomputed = buildAuditEntry({
      prevHash: row.prevHash ?? GENESIS_HASH,
      actorId: row.actorId,
      actorLabel: row.actorLabel,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      description: row.description,
      metadata: row.metadata,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt,
    });

    if (!safeEqual(recomputed.entryHash, row.entryHash)) {
      return {
        valid: false,
        total: rows.length,
        checked: index,
        brokenAtId: row.id,
        reason: "entry_hash tidak sesuai dengan isi baris",
      };
    }

    if (!safeEqual(recomputed.hmacSignature, row.hmacSignature)) {
      return {
        valid: false,
        total: rows.length,
        checked: index,
        brokenAtId: row.id,
        reason: "tanda tangan HMAC tidak valid (kunci berbeda atau baris diubah)",
      };
    }

    expectedPrev = row.entryHash;
  }

  return {
    valid: true,
    total: rows.length,
    checked: rows.length,
    brokenAtId: null,
    reason: null,
  };
}
