import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, KeyRound, Save, ShieldAlert, UserCog } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { ROLE_LABELS, type RoleCode } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { updateUserAction } from "@/lib/actions/users";
import { formatDateTime, formatRelative } from "@/lib/utils/format";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export const metadata = { title: "Edit Pengguna" };
export const dynamic = "force-dynamic";

export default async function EditUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ updated?: string; error?: string }>;
}) {
  const actor = await requireRole(["ADMIN_KEARSIPAN"]);
  const { id } = await params;
  const query = await searchParams;

  const account = await prisma.user.findFirst({
    where: { id, deletedAt: null },
    include: { role: true, division: true },
  });

  if (!account) notFound();

  const [roles, divisions, activeAdmins] = await Promise.all([
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.division.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.user.count({
      where: { deletedAt: null, isActive: true, role: { code: "ADMIN_KEARSIPAN" } },
    }),
  ]);

  const isSelf = account.id === actor.id;
  const isPending = account.pendingApproval;
  const isLastActiveAdmin =
    account.role.code === "ADMIN_KEARSIPAN" && account.isActive && activeAdmins <= 1;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-3">
        <Link
          href="/settings/users"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke daftar pengguna
        </Link>
      </div>

      <PageHeader
        title={account.name}
        description={account.email}
        actions={
          <Link
            href="/settings/users"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Kembali
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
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
        <Badge variant={account.isActive ? "success" : "danger"}>
          {account.isActive ? "Aktif" : "Nonaktif"}
        </Badge>
        {isSelf ? <Badge variant="warning">Akun Anda</Badge> : null}
        <span className="text-[11px] text-muted">
          Dibuat {formatDateTime(account.createdAt)} · login terakhir{" "}
          {account.lastLoginAt ? formatRelative(account.lastLoginAt) : "belum pernah"}
        </span>
      </div>

      {query.updated === "1" ? (
        <Alert tone="success" title="Pengguna diperbarui" className="mb-4">
          Perubahan akun dan role tercatat di audit log.
        </Alert>
      ) : null}
      {query.error ? (
        <Alert tone="danger" title="Perubahan gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      {isPending ? (
        <Alert tone="warning" title="Menunggu persetujuan" className="mb-4">
          Akun ini mendaftar sendiri dan belum disetujui. Menyetujui dapat dilakukan di daftar
          Pengguna, atau dengan mencentang &quot;Akun aktif&quot; lalu menyimpan - status
          persetujuan ikut selesai.
        </Alert>
      ) : null}
      {isSelf ? (
        <Alert tone="info" title="Mengedit akun sendiri" className="mb-4">
          Role dan status aktif akun sendiri dikunci untuk mencegah admin mengunci dirinya. Nama,
          divisi, dan kata sandi masih dapat diubah.
        </Alert>
      ) : null}
      {isLastActiveAdmin ? (
        <Alert tone="warning" title="Admin aktif terakhir" className="mb-4">
          Ini satu-satunya Admin Kearsipan aktif. Sistem menolak perubahan role atau penonaktifan
          sampai ada admin aktif lain.
        </Alert>
      ) : null}

      <form action={updateUserAction}>
        <input type="hidden" name="id" value={account.id} />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCog className="size-4 text-accent-blue" /> Profil & hak akses
            </CardTitle>
            <CardDescription>
              Email tidak dapat diubah lewat form ini untuk menjaga jejak audit.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nama lengkap *</Label>
              <Input
                id="name"
                name="name"
                defaultValue={account.name}
                required
                minLength={3}
                maxLength={120}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email-display">Email</Label>
              <Input id="email-display" value={account.email} readOnly disabled />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="roleId">Role *</Label>
                <Select
                  id="roleId"
                  name={isSelf ? undefined : "roleId"}
                  defaultValue={account.roleId}
                  disabled={isSelf}
                  required
                >
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {ROLE_LABELS[role.code as RoleCode] ?? role.name}
                    </option>
                  ))}
                </Select>
                {isSelf ? <input type="hidden" name="roleId" value={account.roleId} /> : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="divisionId">Divisi</Label>
                <Select id="divisionId" name="divisionId" defaultValue={account.divisionId ?? ""}>
                  <option value="">Tanpa divisi</option>
                  {divisions.map((division) => (
                    <option key={division.id} value={division.id}>
                      {division.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="rounded-lg border border-line bg-canvas/60 p-3">
              <label className="flex items-start gap-2.5 text-[12.5px]">
                <input
                  type="checkbox"
                  name={isSelf ? undefined : "isActive"}
                  defaultChecked={account.isActive}
                  disabled={isSelf}
                  className="mt-0.5 size-4 rounded border-line text-navy-900 focus:ring-accent-blue/30"
                />
                <span>
                  <span className="block font-medium text-navy-900">Akun aktif</span>
                  <span className="block text-[11px] leading-relaxed text-muted">
                    Akun nonaktif tidak dapat login. Sesi aktif berikutnya akan ditolak karena user
                    selalu dibaca ulang dari database.
                  </span>
                </span>
              </label>
              {isSelf ? <input type="hidden" name="isActive" value="on" /> : null}
            </div>

            {!isSelf ? (
              <Alert tone="warning" title="Perubahan role & status">
                Mengubah role atau menonaktifkan akun akan langsung memengaruhi akses berikutnya dan
                tercatat sebagai <span className="font-medium">Ubah hak akses</span> di audit log.
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card className="mt-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-accent-blue" /> Reset kata sandi
            </CardTitle>
            <CardDescription>
              Biarkan kosong jika tidak ingin mengubah kata sandi. Kata sandi lama tidak dapat
              ditampilkan.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-1.5">
              <Label htmlFor="password">Kata sandi baru</Label>
              <Input
                id="password"
                name="password"
                type="password"
                minLength={8}
                autoComplete="new-password"
                placeholder="Minimal 8 karakter, huruf + angka"
              />
              {account.isActive ? null : (
                <p className="flex items-center gap-1.5 text-[11px] text-amber-700">
                  <ShieldAlert className="size-3.5" /> Akun sedang nonaktif. Mengubah kata sandi
                  tidak otomatis mengaktifkannya.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Link href="/settings/users" className={buttonVariants({ variant: "outline" })}>
            Batal
          </Link>
          <Button type="submit">
            <Save /> Simpan perubahan
          </Button>
        </div>
      </form>
    </div>
  );
}
