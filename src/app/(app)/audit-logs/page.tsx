import Link from "next/link";
import type { Prisma } from "@prisma/client";
import {
  CheckCircle2,
  Filter,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { verifyAuditChain } from "@/lib/security/audit-chain";
import { ACTION_LABELS, actionLabel } from "@/lib/utils/labels";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Audit Log" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function buildHref(base: SearchParams, overrides: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(base)) {
    const single = first(value);
    if (single) params.set(key, single);
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined || value === "") params.delete(key);
    else params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/audit-logs?${query}` : "/audit-logs";
}

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);
  const params = await searchParams;

  const q = first(params.q).trim();
  const action = first(params.action);
  const page = Math.max(1, Number.parseInt(first(params.page), 10) || 1);

  const filters: Prisma.AuditLogWhereInput[] = [];
  if (q) {
    filters.push({
      OR: [
        { description: { contains: q } },
        { actorLabel: { contains: q } },
        { entityId: { contains: q } },
      ],
    });
  }
  if (action) filters.push({ action });
  const where: Prisma.AuditLogWhereInput = filters.length > 0 ? { AND: filters } : {};

  const [rows, total, allRows] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { id: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { actor: { select: { name: true } } },
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ orderBy: { id: "asc" } }),
  ]);

  const chain = verifyAuditChain(allRows);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(q || action);

  return (
    <div>
      <PageHeader
        title="Audit Log"
        description="Jejak aktivitas append-only dengan hash chain dan HMAC. Setiap baris terhubung ke baris sebelumnya; perubahan data akan terdeteksi."
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-navy-50 text-navy-800">
              <ScrollText className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Total entri</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(chain.total)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span
              className={
                chain.valid
                  ? "grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700"
                  : "grid size-9 place-items-center rounded-lg bg-red-50 text-red-700"
              }
            >
              {chain.valid ? <ShieldCheck className="size-4" /> : <ShieldAlert className="size-4" />}
            </span>
            <div>
              <p className="text-[11px] text-muted">Status rantai</p>
              <p
                className={
                  chain.valid
                    ? "text-[13px] font-semibold text-emerald-700"
                    : "text-[13px] font-semibold text-red-700"
                }
              >
                {chain.valid ? "Valid & konsisten" : `Rusak di id ${chain.brokenAtId}`}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-700">
              <CheckCircle2 className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Diperiksa</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(chain.checked)} / {formatNumber(chain.total)}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {!chain.valid ? (
        <Alert tone="danger" title="Hash chain tidak valid" className="mb-4">
          {chain.reason} (id {chain.brokenAtId}). Periksa akses database dan kunci{" "}
          <span className="font-mono">AUDIT_HMAC_KEY</span>. Jangan mengubah baris audit secara manual.
        </Alert>
      ) : (
        <Alert tone="success" title="Integritas rantai audit valid" className="mb-4">
          Seluruh {formatNumber(chain.total)} entri cocok dengan hash dan tanda tangan HMAC-nya.
        </Alert>
      )}

      <Card className="mb-4">
        <CardContent className="p-4">
          <form action="/audit-logs" method="get" className="grid gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-7">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari deskripsi, pelaku, atau ID entitas…"
                className="pl-9"
                aria-label="Cari audit log"
              />
            </div>
            <div className="md:col-span-4">
              <Select name="action" defaultValue={action} aria-label="Filter aksi">
                <option value="">Semua aksi</option>
                {Object.keys(ACTION_LABELS)
                  .sort()
                  .map((key) => (
                    <option key={key} value={key}>
                      {ACTION_LABELS[key]}
                    </option>
                  ))}
              </Select>
            </div>
            <div className="md:col-span-1">
              <Button type="submit" className="w-full" aria-label="Terapkan filter">
                <Filter className="size-4" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="bg-canvas/60">
              <TableHead>Waktu / aksi</TableHead>
              <TableHead>Pelaku</TableHead>
              <TableHead className="hidden lg:table-cell">Deskripsi</TableHead>
              <TableHead className="hidden md:table-cell">Entitas</TableHead>
              <TableHead className="hidden xl:table-cell">Hash</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="min-w-[180px]">
                  <p className="text-[12px] font-medium text-navy-900">
                    {actionLabel(entry.action)}
                  </p>
                  <p className="text-[10.5px] text-muted">{formatDateTime(entry.createdAt)}</p>
                </TableCell>
                <TableCell className="text-[12px] text-navy-800">
                  {entry.actor?.name ?? entry.actorLabel ?? "Sistem"}
                  {entry.ipAddress ? (
                    <span className="block text-[10px] text-slate-400">{entry.ipAddress}</span>
                  ) : null}
                </TableCell>
                <TableCell className="hidden max-w-[420px] lg:table-cell">
                  <p className="truncate text-[11.5px] text-muted">{entry.description ?? "—"}</p>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {entry.entityType ? (
                    <Badge variant="outline">{entry.entityType}</Badge>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="hidden xl:table-cell">
                  <span className="font-mono text-[10.5px] text-slate-400">
                    {entry.entryHash.slice(0, 14)}…
                  </span>
                  {entry.id === chain.brokenAtId ? (
                    <Badge variant="danger" className="ml-1">
                      <XCircle className="size-3" /> rusak
                    </Badge>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex flex-col gap-2 border-t border-line px-4 py-3 text-[12px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            Menampilkan {formatNumber((page - 1) * PAGE_SIZE + 1)}–
            {formatNumber(Math.min(page * PAGE_SIZE, total))} dari {formatNumber(total)} entri
          </p>
          <div className="flex items-center gap-1.5">
            {page > 1 ? (
              <Link
                href={buildHref(params, { page: page - 1 })}
                className="rounded-md border border-line px-2.5 py-1 hover:bg-navy-50"
              >
                Sebelumnya
              </Link>
            ) : null}
            <span className="px-2 tabular">
              {page} / {pageCount}
            </span>
            {page < pageCount ? (
              <Link
                href={buildHref(params, { page: page + 1 })}
                className="rounded-md border border-line px-2.5 py-1 hover:bg-navy-50"
              >
                Berikutnya
              </Link>
            ) : null}
          </div>
        </div>
      </Card>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-teal" /> Bagaimana rantai ini bekerja
          </CardTitle>
          <CardDescription>
            entry_hash = SHA-256(prev_hash + payload), ditandatangani HMAC-SHA256.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5 text-[11.5px] leading-relaxed text-muted">
          <p>
            Setiap baris menyimpan hash baris sebelumnya. Mengubah atau menghapus satu baris akan
            memutus semua baris setelahnya, sehingga verifikasi menunjuk id pertama yang rusak.
          </p>
          <p>
            Ini <b>tamper-evident</b>, bukan tamper-proof: penyerang dengan akses tulis database dan
            kunci HMAC dapat menyusun ulang rantai. Simpan kunci di server dan batasi hak DELETE
            tabel audit.
          </p>
          <p className="text-[10.5px] text-slate-400">
            Verifikasi CLI: <span className="font-mono">npm run audit:verify</span>
          </p>
        </CardContent>
      </Card>

      {hasFilters && rows.length === 0 ? (
        <Alert tone="info" title="Tidak ada entri yang cocok" className="mt-4">
          Ubah kata kunci atau filter aksi.
        </Alert>
      ) : null}
    </div>
  );
}
