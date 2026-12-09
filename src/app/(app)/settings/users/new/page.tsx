import Link from "next/link";
import { ArrowLeft, UserPlus } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { ROLE_LABELS, type RoleCode } from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { createUserAction } from "@/lib/actions/users";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export const metadata = { title: "Tambah Pengguna" };
export const dynamic = "force-dynamic";

export default async function NewUserPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireRole(["ADMIN_KEARSIPAN"]);
  const query = await searchParams;

  const [roles, divisions] = await Promise.all([
    prisma.role.findMany({ orderBy: { name: "asc" } }),
    prisma.division.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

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
        title="Tambah Pengguna"
        description="Buat akun baru dengan role dan divisi yang tepat. Kata sandi awal sebaiknya segera diganti oleh pemilik akun."
      />

      {query.error ? (
        <Alert tone="danger" title="Pengguna gagal dibuat" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      <form action={createUserAction}>
        <Card>
          <CardHeader>
            <CardTitle>Informasi akun</CardTitle>
            <CardDescription>Semua field bertanda * wajib diisi.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nama lengkap *</Label>
              <Input id="name" name="name" required minLength={3} maxLength={120} autoComplete="name" />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                name="email"
                type="email"
                required
                maxLength={160}
                autoComplete="email"
                placeholder="nama@perusahaan.test"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Kata sandi awal *</Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
              />
              <p className="text-[10.5px] text-muted">
                Minimal 8 karakter, memuat huruf dan angka. Disimpan sebagai hash bcrypt.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="roleId">Role *</Label>
                <Select id="roleId" name="roleId" required defaultValue="">
                  <option value="" disabled>
                    Pilih role…
                  </option>
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {ROLE_LABELS[role.code as RoleCode] ?? role.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="divisionId">Divisi</Label>
                <Select id="divisionId" name="divisionId" defaultValue="">
                  <option value="">Tanpa divisi</option>
                  {divisions.map((division) => (
                    <option key={division.id} value={division.id}>
                      {division.name}
                    </option>
                  ))}
                </Select>
                <p className="text-[10.5px] text-muted">
                  Divisi menentukan cakupan dokumen Terbatas/Rahasia. Wajib untuk pengguna yang
                  akan mengunggah dokumen.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Link href="/settings/users" className={buttonVariants({ variant: "outline" })}>
            Batal
          </Link>
          <Button type="submit">
            <UserPlus /> Buat pengguna
          </Button>
        </div>
      </form>
    </div>
  );
}
