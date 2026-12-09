import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Akses ditolak" };

export default function ForbiddenPage() {
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title="Akses ditolak"
        description="Role Anda tidak memiliki kewenangan untuk membuka halaman ini."
      />
      <Card>
        <CardHeader>
          <span className="grid size-11 place-items-center rounded-xl bg-red-50 text-red-600">
            <ShieldAlert className="size-5" />
          </span>
          <CardTitle className="mt-2">Hak akses tidak mencukupi</CardTitle>
          <CardDescription className="leading-relaxed">
            Pembatasan ini diperiksa di server (bukan hanya menyembunyikan menu). Jika Anda
            memerlukan akses, hubungi Admin Kearsipan untuk penyesuaian role.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/dashboard" className={buttonVariants({ size: "sm" })}>
            Kembali ke dashboard
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
