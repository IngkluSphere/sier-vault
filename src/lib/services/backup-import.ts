import "server-only";
import { prisma } from "@/lib/db";

/**
 * Impor (merge) backup JSON ke database.
 *
 * Prinsip:
 * - Tidak pernah menimpa/menghapus data yang sudah ada.
 * - Baris dengan id/kunci unik yang sudah ada dilewati (INSERT IGNORE).
 * - Baris anak yang induknya tidak ada dilewati agar tidak melanggar foreign key.
 * - Audit log hanya diimpor bila tabelnya masih kosong (menjaga keaslian rantai).
 */

type Row = Record<string, unknown>;

type ParentRef = { field: string; table: string; optional?: boolean };

type TableSpec = {
  key: string;
  model: string;
  dateFields?: string[];
  parents?: ParentRef[];
};

const TABLES: TableSpec[] = [
  { key: "companies", model: "company", dateFields: ["createdAt", "updatedAt"] },
  {
    key: "divisions",
    model: "division",
    dateFields: ["createdAt", "updatedAt"],
    parents: [{ field: "companyId", table: "companies" }],
  },
  { key: "roles", model: "role" },
  {
    key: "users",
    model: "user",
    dateFields: ["lastLoginAt", "deletedAt", "createdAt", "updatedAt"],
    parents: [
      { field: "roleId", table: "roles" },
      { field: "divisionId", table: "divisions", optional: true },
    ],
  },
  { key: "categories", model: "documentCategory", dateFields: ["createdAt", "updatedAt"] },
  {
    key: "documents",
    model: "document",
    dateFields: ["docDate", "validFrom", "validUntil", "deletedAt", "createdAt", "updatedAt"],
    parents: [
      { field: "categoryId", table: "categories" },
      { field: "divisionId", table: "divisions" },
      { field: "companyId", table: "companies" },
      { field: "picUserId", table: "users", optional: true },
      { field: "uploaderId", table: "users" },
      { field: "deletedById", table: "users", optional: true },
    ],
  },
  {
    key: "versions",
    model: "documentVersion",
    dateFields: ["ocrProcessedAt", "createdAt"],
    parents: [
      { field: "documentId", table: "documents" },
      { field: "uploadedById", table: "users" },
    ],
  },
  {
    key: "metadata",
    model: "documentMetadata",
    dateFields: ["createdAt", "updatedAt"],
    parents: [{ field: "documentId", table: "documents" }],
  },
  {
    key: "hashes",
    model: "documentHash",
    dateFields: ["verifiedAt", "createdAt"],
    parents: [
      { field: "documentId", table: "documents" },
      { field: "versionId", table: "versions" },
      { field: "verifiedById", table: "users", optional: true },
    ],
  },
  {
    key: "buildings",
    model: "archiveBuilding",
    dateFields: ["createdAt", "updatedAt"],
    parents: [{ field: "companyId", table: "companies" }],
  },
  {
    key: "rooms",
    model: "archiveRoom",
    dateFields: ["createdAt", "updatedAt"],
    parents: [{ field: "buildingId", table: "buildings" }],
  },
  {
    key: "cabinets",
    model: "archiveCabinet",
    dateFields: ["createdAt", "updatedAt"],
    parents: [{ field: "roomId", table: "rooms" }],
  },
  {
    key: "shelves",
    model: "archiveShelf",
    dateFields: ["createdAt", "updatedAt"],
    parents: [{ field: "cabinetId", table: "cabinets" }],
  },
  {
    key: "boxes",
    model: "archiveBox",
    dateFields: ["deletedAt", "createdAt", "updatedAt"],
    parents: [{ field: "shelfId", table: "shelves" }],
  },
  {
    key: "physicals",
    model: "physicalArchive",
    dateFields: ["lastCheckedAt", "deletedAt", "createdAt", "updatedAt"],
    parents: [
      { field: "documentId", table: "documents" },
      { field: "boxId", table: "boxes", optional: true },
      { field: "custodianUserId", table: "users", optional: true },
    ],
  },
  { key: "qrCodes", model: "qrCode", dateFields: ["generatedAt"] },
  {
    key: "movements",
    model: "documentMovement",
    dateFields: ["movedAt"],
    parents: [
      { field: "physicalArchiveId", table: "physicals" },
      { field: "documentId", table: "documents" },
      { field: "movedById", table: "users" },
    ],
  },
  {
    key: "borrowRequests",
    model: "borrowRequest",
    dateFields: ["requestedFrom", "requestedUntil", "reviewedAt", "createdAt", "updatedAt"],
    parents: [
      { field: "documentId", table: "documents" },
      { field: "physicalArchiveId", table: "physicals" },
      { field: "requesterId", table: "users" },
      { field: "divisionId", table: "divisions" },
      { field: "reviewedById", table: "users", optional: true },
    ],
  },
  {
    key: "borrowRecords",
    model: "borrowRecord",
    dateFields: ["handoverAt", "dueAt", "returnedAt", "createdAt", "updatedAt"],
    parents: [
      { field: "borrowRequestId", table: "borrowRequests" },
      { field: "handoverById", table: "users" },
      { field: "receivedById", table: "users", optional: true },
    ],
  },
  {
    key: "approvals",
    model: "approvalWorkflow",
    dateFields: ["submittedAt", "decidedAt", "updatedAt"],
    parents: [
      { field: "documentId", table: "documents" },
      { field: "versionId", table: "versions" },
      { field: "submittedById", table: "users" },
      { field: "decidedById", table: "users", optional: true },
    ],
  },
  {
    key: "approvalHistories",
    model: "approvalHistory",
    dateFields: ["createdAt"],
    parents: [
      { field: "workflowId", table: "approvals" },
      { field: "actorId", table: "users" },
    ],
  },
  {
    key: "monitoring",
    model: "contractMonitoring",
    dateFields: ["lastCheckedAt", "nextCheckAt", "updatedAt"],
    parents: [
      { field: "documentId", table: "documents" },
      { field: "picUserId", table: "users", optional: true },
    ],
  },
  {
    key: "notifications",
    model: "notification",
    dateFields: ["readAt", "createdAt"],
    parents: [{ field: "userId", table: "users" }],
  },
  {
    key: "auditLogs",
    model: "auditLog",
    dateFields: ["createdAt"],
    parents: [{ field: "actorId", table: "users", optional: true }],
  },
];

export type ImportTableResult = {
  table: string;
  attempted: number;
  inserted: number;
  skipped: number;
  note?: string;
};

export type ImportSummary = {
  tables: ImportTableResult[];
  inserted: number;
  skipped: number;
  generatedAt: string | null;
};

type Delegate = {
  createMany(args: { data: never[]; skipDuplicates?: boolean }): Promise<{ count: number }>;
  findMany(args: {
    where: { id: { in: (string | number)[] } };
    select: { id: true };
  }): Promise<{ id: string | number }[]>;
  count(): Promise<number>;
};

function prepareRows(spec: TableSpec, rows: unknown[]): Row[] {
  const dateFields = new Set(spec.dateFields ?? []);
  return rows
    .filter((row): row is Row => Boolean(row) && typeof row === "object" && !Array.isArray(row))
    .map((row) => {
      const output: Row = {};
      for (const [key, value] of Object.entries(row)) {
        if (dateFields.has(key) && typeof value === "string") {
          const date = new Date(value);
          output[key] = Number.isNaN(date.getTime()) ? null : date;
        } else {
          output[key] = value;
        }
      }
      // Backup tidak menyimpan hash sandi: akun hasil impor harus direset Admin.
      if (spec.key === "users" && typeof output.passwordHash !== "string") {
        output.passwordHash = "!imported-no-password";
      }
      return output;
    });
}

export async function importBackupJson(
  json: string,
  actor: { id: string; email: string },
): Promise<ImportSummary> {
  let parsed: { format?: string; generatedAt?: string; data?: Record<string, unknown> };
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("File bukan JSON yang valid.");
  }

  if (!parsed.data || typeof parsed.data !== "object") {
    throw new Error("Struktur backup tidak dikenali (tidak ada objek data).");
  }

  const data = parsed.data;
  const summary: ImportSummary = {
    tables: [],
    inserted: 0,
    skipped: 0,
    generatedAt: parsed.generatedAt ?? null,
  };

  const validIds = new Map<string, Set<string>>();
  const modelByKey = new Map(TABLES.map((table) => [table.key, table.model]));

  await prisma.$transaction(
    async (tx) => {
      const db = tx as unknown as Record<string, Delegate>;

      for (const spec of TABLES) {
        const raw = data[spec.key];
        if (!Array.isArray(raw) || raw.length === 0) continue;

        // Jaga rantai audit: jangan campur audit log lama dengan yang baru.
        if (spec.key === "auditLogs" && (await db.auditLog.count()) > 0) {
          summary.tables.push({
            table: spec.key,
            attempted: raw.length,
            inserted: 0,
            skipped: raw.length,
            note: "Dilewati: audit log sudah ada (menjaga keaslian rantai).",
          });
          summary.skipped += raw.length;
          continue;
        }

        let rows = prepareRows(spec, raw);

        for (const parent of spec.parents ?? []) {
          let ids = validIds.get(parent.table);
          if (!ids) {
            // Tabel induk tidak ikut di file backup: periksa ke database.
            const parentModel = modelByKey.get(parent.table);
            const referenced = [
              ...new Set(
                rows
                  .map((row) => row[parent.field])
                  .filter((value) => value !== null && value !== undefined)
                  .map((value) => String(value)),
              ),
            ];
            const present =
              parentModel && referenced.length > 0
                ? await db[parentModel].findMany({
                    where: { id: { in: referenced } },
                    select: { id: true },
                  })
                : [];
            ids = new Set(present.map((row) => String(row.id)));
            validIds.set(parent.table, ids);
          }
          rows = rows.filter((row) => {
            const value = row[parent.field];
            if (value === null || value === undefined) return !parent.optional ? false : true;
            if (ids.has(String(value))) return true;
            if (parent.optional) {
              row[parent.field] = null;
              return true;
            }
            return false;
          });
        }

        const attempted = rows.length;
        let inserted = 0;

        if (attempted > 0) {
          const result = await db[spec.model].createMany({
            data: rows as never[],
            skipDuplicates: true,
          });
          inserted = result.count;
        }

        summary.tables.push({
          table: spec.key,
          attempted,
          inserted,
          skipped: raw.length - inserted,
        });
        summary.inserted += inserted;
        summary.skipped += raw.length - inserted;

        const candidateIds = rows
          .map((row) => row.id)
          .filter((id): id is string | number => typeof id === "string" || typeof id === "number");

        if (candidateIds.length > 0) {
          const present = await db[spec.model].findMany({
            where: { id: { in: candidateIds } },
            select: { id: true },
          });
          validIds.set(spec.key, new Set(present.map((row) => String(row.id))));
        }
      }
    },
    { maxWait: 10_000, timeout: 120_000 },
  );

  // Ringkasan diimpor tidak ditulis ke audit di sini; route handler yang mencatat.

  return summary;
}

