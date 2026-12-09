import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ArrowRight, Filter, Plus, Search, ShieldCheck, UserRound, Users } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { approveUserAction, rejectUserAction } from "@/lib/actions/users";
import { ROLE_LABELS, type RoleCode } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata = { title: "Manajemen Pengguna" };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default async function UsersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireRole(["ADMIN_KEARSIPAN"]);
  const params = await searchParams;

  const q = first(params.q).trim();
  const roleCode = first(params.role);
  const status = first(params.status);

  const filters: Prisma.UserWhereInput[] = [{ deletedAt: null }];
  if (q) {
    filters.push({ OR: [{ name: { contains: q } }, { email: { contains: q } }] });
  }
  if (roleCode) filters.push({ role: { code: roleCode } });
  if (status === "active") filters.push({ isActive: true });
  if (status === "inactive") filters.push({ isActive: false });

  const where: Prisma.UserWhereInput = { AND: filters };

  const [users, total, allUsers, roles, divisions] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      take: 100,
      include: { role: true, division: true },
    }),
    prisma.user.count({ where }),
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.division.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const activeAdmins = await prisma.user.count({
    where: { deletedAt: null, isActive: true, role: { code: "ADMIN_KEARSIPAN" } },
  });

  const pendingUsers = await prisma.user.findMany({
    where: { deletedAt: null, pendingApproval: true },
    orderBy: { createdAt: "asc" },
    include: { role: true },
  });

  return (
    <div>
      <PageHeader
        title="Manajemen Pengguna"
        description="Kelola akun, role, dan divisi. Hak akses diverifikasi ulang di server pada setiap permintaan; perubahan role langsung berlaku tanpa login ulang."
        actions={
          <Link href="/settings/users/new" className={buttonVariants({ size: "sm" })}>
            <Plus /> Tambah pengguna
          </Link>
        }
      />

      {first(params.created) === "1" ? (
        <Alert tone="success" title="Pengguna dibuat" className="mb-4">
          Akun baru dapat langsung masuk memakai kata sandi yang Anda tetapkan.
        </Alert>
      ) : null}
      {first(params.updated) === "1" ? (
        <Alert tone="success" title="Pengguna diperbarui" className="mb-4">
          Perubahan akun dan role tercatat di audit log.
        </Alert>
      ) : null}
      {first(params.approved) === "1" ? (
        <Alert tone="success" title="Pendaftaran disetujui" className="mb-4">
          Akun sudah aktif dan pemohon menerima notifikasi. Role dapat diubah dari daftar pengguna.
        </Alert>
      ) : null}
      {first(params.rejected) === "1" ? (
        <Alert tone="success" title="Pendaftaran ditolak" className="mb-4">
          Akun pendaftar dinonaktifkan (soft delete) dan tercatat di audit log.
        </Alert>
      ) : null}
      {first(params.error) ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {first(params.error)}
        </Alert>
      ) : null}

      {pendingUsers.length > 0 ? (
        <Card className="mb-4 border-amber-200">
          <CardContent className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-navy-900">
                <UserRound className="size-4 text-amber-600" />
                Pendaftaran menunggu persetujuan
              </p>
              <Badge variant="warning">{formatNumber(pendingUsers.length)} akun</Badge>
            </div>
            <ul className="space-y-2">
              {pendingUsers.map((account) => (
                <li
                  key={account.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas/50 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-navy-900">
                      {account.name}{" "}
                      <span className="font-normal text-muted">({account.email})</span>
                    </p>
                    <p className="text-[10.5px] text-muted">
                      NIK {account.nik ?? "—"} · HP {account.phone ?? "—"} · Role awal{" "}
                      {account.role.name} · {formatRelative(account.createdAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <form action={approveUserAction}>
                      <input type="hidden" name="id" value={account.id} />
                      <Button type="submit" size="sm">
                        Setujui
                      </Button>
                    </form>
                    <form action={rejectUserAction}>
                      <input type="hidden" name="id" value={account.id} />
                      <Button type="submit" size="sm" variant="outline" className="text-danger">
                        Tolak
                      </Button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-navy-50 text-navy-800">
              <Users className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Total pengguna</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(allUsers)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
              <ShieldCheck className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Admin aktif</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(activeAdmins)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-sky-50 text-sky-700">
              <UserRound className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Hasil filter</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(total)}
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-teal-50 text-teal-700">
              <Users className="size-4" />
            </span>
            <div>
              <p className="text-[11px] text-muted">Divisi</p>
              <p className="font-display text-lg font-semibold text-navy-900 tabular">
                {formatNumber(divisions.length)}
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      <Card className="mb-4">
        <CardContent className="p-4">
          <form action="/settings/users" method="get" className="grid gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari nama atau email…"
                className="pl-9"
                aria-label="Cari pengguna"
              />
            </div>
            <div className="md:col-span-3">
              <Select name="role" defaultValue={roleCode} aria-label="Filter role">
                <option value="">Semua role</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.code}>
                    {ROLE_LABELS[role.code as RoleCode] ?? role.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="md:col-span-2">
              <Select name="status" defaultValue={status} aria-label="Filter status akun">
                <option value="">Semua status</option>
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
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

      {users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Tidak ada pengguna yang cocok"
          description="Ubah kata kunci/filter, atau tambahkan akun baru. Setiap akun harus memiliki role dan sebaiknya memiliki divisi."
          action={
            <Link href="/settings/users/new" className={buttonVariants({ size: "sm" })}>
              <Plus /> Tambah pengguna
            </Link>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-canvas/60">
                <TableHead>Pengguna</TableHead>
                <TableHead className="hidden md:table-cell">Divisi</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Login terakhir</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((account) => (
                <TableRow key={account.id} className="group">
                  <TableCell className="min-w-[220px]">
                    <Link href={`/settings/users/${account.id}`} className="block">
                      <span className="font-medium text-navy-900 group-hover:text-accent-blue">
                        {account.name}
                      </span>
                      <span className="mt-0.5 block text-[11.5px] text-muted">{account.email}</span>
                      <span className="mt-1 block text-[10.5px] text-slate-400 lg:hidden">
                        {account.lastLoginAt
                          ? `Login ${formatRelative(account.lastLoginAt)}`
                          : "Belum pernah login"}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-[12.5px] text-muted md:table-cell">
                    {account.division?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        account.role.code === "ADMIN_KEARSIPAN"
                          ? "navy"
                          : account.role.code === "HUKUM_BISNIS"
                            ? "info"
                            : "outline"
                      }
                    >
                      {ROLE_LABELS[account.role.code as RoleCode] ?? account.role.name}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {account.pendingApproval ? (
                      <Badge variant="warning">Menunggu persetujuan</Badge>
                    ) : (
                      <Badge variant={account.isActive ? "success" : "danger"}>
                        {account.isActive ? "Aktif" : "Nonaktif"}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-[11.5px] text-muted lg:table-cell">
                    {account.lastLoginAt ? (
                      <>
                        {formatDateTime(account.lastLoginAt)}
                        <br />
                        <span className="text-slate-400">{formatRelative(account.lastLoginAt)}</span>
                      </>
                    ) : (
                      "Belum pernah"
                    )}
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/settings/users/${account.id}`}
                      className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-navy-50 hover:text-accent-blue"
                      aria-label={`Edit ${account.name}`}
                    >
                      <ArrowRight className="size-4" />
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="border-t border-line px-4 py-3 text-[11.5px] text-muted">
            Menampilkan {formatNumber(users.length)} dari {formatNumber(total)} pengguna
            {total > users.length ? " (maksimal 100 per halaman)" : ""}.
          </div>
        </Card>
      )}
    </div>
  );
}
