import { redirect } from "next/navigation";
import { QrCode, Search } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const metadata = { title: "Scan QR Arsip" };
export const dynamic = "force-dynamic";

export default async function ScanPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  await requireUser();
  const query = await searchParams;
  const code = query.code?.trim();
  if (code) redirect(`/scan/${encodeURIComponent(code)}`);

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title="Scan QR Arsip"
        description="Buka kamera ponsel pada QR di label boks/dokumen, atau masukkan kode arsip manual."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <QrCode className="size-4 text-accent-blue" /> Kode arsip
          </CardTitle>
          <CardDescription>
            Kode tercetak di bawah QR, misalnya <span className="font-mono">ARS-2026-0001</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action="/scan" method="get" className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="code">Kode QR / arsip</Label>
              <Input id="code" name="code" required maxLength={80} placeholder="ARS-2026-0001" />
            </div>
            <Button type="submit" className="w-full">
              <Search /> Buka arsip
            </Button>
          </form>

          <Alert tone="info" title="Cara kerja">
            QR berisi tautan ke halaman ini. Setelah kode dikenali, sistem membuka detail arsip
            sesuai kewenangan Anda; kode milik dokumen yang tidak boleh Anda akses akan ditolak.
          </Alert>
        </CardContent>
      </Card>
    </div>
  );
}
