import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Save } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import {
  CONFIDENTIALITY_LABELS,
  CONFIDENTIALITY_LEVELS,
  canEditDocument,
  canSetConfidentiality,
  canUploadCategory,
} from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { updateDocumentAction } from "@/lib/actions/documents";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export const metadata = { title: "Edit Metadata Dokumen" };
export const dynamic = "force-dynamic";

function dateValue(value: Date | null): string {
  if (!value) return "";
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default async function EditDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;

  const document = await prisma.document.findFirst({
    where: { id, deletedAt: null },
    include: { category: true },
  });

  if (!document) notFound();
  if (!canEditDocument(user.role, user.id, user.divisionId, document)) {
    redirect("/forbidden");
  }

  const [allCategories, allDivisions, picUsers] = await Promise.all([
    prisma.documentCategory.findMany({ orderBy: { sortOrder: "asc" } }),
    prisma.division.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        ...(user.role === "ADMIN_KEARSIPAN" || !user.divisionId
          ? {}
          : { divisionId: user.divisionId }),
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, division: { select: { name: true } } },
    }),
  ]);

  const categories = allCategories.filter(
    (category) =>
      category.id === document.categoryId ||
      user.role === "ADMIN_KEARSIPAN" ||
      canUploadCategory(user.role, category.code),
  );

  const divisions =
    user.role === "ADMIN_KEARSIPAN"
      ? allDivisions
      : allDivisions.filter((division) => division.id === user.divisionId);

  const confidentialityOptions = CONFIDENTIALITY_LEVELS.filter((level) =>
    canSetConfidentiality(user.role, level),
  );
  const confidentialityEscalated = !confidentialityOptions.includes(document.confidentiality);

  const isAdmin = user.role === "ADMIN_KEARSIPAN";

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-3">
        <Link
          href={`/documents/${document.id}`}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke detail dokumen
        </Link>
      </div>

      <PageHeader
        title="Edit Metadata Dokumen"
        description={`${document.docNumber} · ${document.title}`}
        actions={
          <Link
            href={`/documents/${document.id}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Batal
          </Link>
        }
      />

      {query.error ? (
        <Alert tone="danger" title="Perubahan tidak tersimpan" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      {confidentialityEscalated ? (
        <Alert tone="warning" title="Kerahasiaan di luar kewenangan role Anda" className="mb-4">
          Dokumen saat ini bertingkat{" "}
          {CONFIDENTIALITY_LABELS[document.confidentiality]}. Role Anda hanya boleh memilih{" "}
          {confidentialityOptions.map((level) => CONFIDENTIALITY_LABELS[level]).join(", ")}.
          Menyimpan perubahan akan menurunkan tingkat kerahasiaan ke pilihan yang tersedia.
        </Alert>
      ) : null}

      <Alert tone="info" title="Yang dapat diubah" className="mb-4">
        Form ini mengubah metadata dan status kerahasiaan, bukan isi berkas. Untuk mengganti berkas
        perlu unggahan versi baru (tersedia pada tahap lanjutan). Semua perubahan dicatat di audit
        log.
      </Alert>

      <form action={updateDocumentAction}>
        <input type="hidden" name="id" value={document.id} />

        <Card>
          <CardHeader>
            <CardTitle>Metadata kanonis</CardTitle>
            <CardDescription>Field bertanda * wajib diisi.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="docNumber">Nomor dokumen *</Label>
              <Input
                id="docNumber"
                name="docNumber"
                defaultValue={document.docNumber}
                required
                minLength={3}
                maxLength={120}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="title">Nama dokumen *</Label>
              <Input
                id="title"
                name="title"
                defaultValue={document.title}
                required
                minLength={3}
                maxLength={255}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="categoryId">Kategori *</Label>
              <Select id="categoryId" name="categoryId" defaultValue={document.categoryId} required>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confidentiality">Kerahasiaan *</Label>
              <Select
                id="confidentiality"
                name="confidentiality"
                defaultValue={document.confidentiality}
                required
              >
                {confidentialityOptions.map((level) => (
                  <option key={level} value={level}>
                    {CONFIDENTIALITY_LABELS[level]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="divisionId">Divisi pemilik *</Label>
              <Select
                id="divisionId"
                name="divisionId"
                defaultValue={document.divisionId}
                disabled={!isAdmin}
                required
              >
                {divisions.map((division) => (
                  <option key={division.id} value={division.id}>
                    {division.name}
                  </option>
                ))}
              </Select>
              {!isAdmin ? (
                <input type="hidden" name="divisionId" value={document.divisionId} />
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="picUserId">PIC dokumen</Label>
              <Select id="picUserId" name="picUserId" defaultValue={document.picUserId ?? ""}>
                <option value="">Tanpa PIC</option>
                {picUsers.map((pic) => (
                  <option key={pic.id} value={pic.id}>
                    {pic.name}
                    {pic.division?.name ? ` — ${pic.division.name}` : ""}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="docDate">Tanggal dokumen</Label>
              <Input
                id="docDate"
                name="docDate"
                type="date"
                defaultValue={dateValue(document.docDate)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="validFrom">Berlaku sejak</Label>
              <Input
                id="validFrom"
                name="validFrom"
                type="date"
                defaultValue={dateValue(document.validFrom)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="validUntil">
                Berlaku sampai {document.category.requiresExpiry ? "*" : ""}
              </Label>
              <Input
                id="validUntil"
                name="validUntil"
                type="date"
                defaultValue={dateValue(document.validUntil)}
                required={document.category.requiresExpiry}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="contractValue">
                Nilai kontrak (Rp) {document.category.requiresValue ? "*" : ""}
              </Label>
              <Input
                id="contractValue"
                name="contractValue"
                inputMode="decimal"
                defaultValue={document.contractValue ? document.contractValue.toString() : ""}
                required={document.category.requiresValue}
              />
              <p className="text-[10.5px] text-muted">Angka saja, tanpa titik ribuan.</p>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="notes">Catatan internal</Label>
              <Textarea
                id="notes"
                name="notes"
                defaultValue={document.notes ?? ""}
                maxLength={2000}
              />
            </div>
          </CardContent>
        </Card>

        <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Link
            href={`/documents/${document.id}`}
            className={buttonVariants({ variant: "outline" })}
          >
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
