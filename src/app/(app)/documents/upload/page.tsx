import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import {
  CONFIDENTIALITY_LEVELS,
  canSetConfidentiality,
  canUploadCategory,
} from "@/lib/auth/roles";
import { prisma } from "@/lib/db";
import { MAX_UPLOAD_BYTES } from "@/lib/storage";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { UploadWizard } from "@/components/documents/upload-wizard";

export const metadata = { title: "Unggah Dokumen" };
export const dynamic = "force-dynamic";

export default async function UploadDocumentPage() {
  const user = await requireUser();

  const [allCategories, divisions, picUsers] = await Promise.all([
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

  const categories = allCategories
    .filter((category) => canUploadCategory(user.role, category.code))
    .map((category) => ({
      id: category.id,
      code: category.code,
      name: category.name,
      requiresExpiry: category.requiresExpiry,
      requiresValue: category.requiresValue,
    }));

  const confidentialityOptions = CONFIDENTIALITY_LEVELS.filter((level) =>
    canSetConfidentiality(user.role, level),
  );

  const allowedDivisions =
    user.role === "ADMIN_KEARSIPAN"
      ? divisions
      : divisions.filter((division) => division.id === user.divisionId);

  return (
    <div>
      <PageHeader
        title="Unggah Dokumen"
        description="Unggah berkas, jalankan OCR di browser, lalu verifikasi metadata sebelum menyimpan. Semua field dapat dikoreksi manual."
        actions={
          <Link href="/documents" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft /> Kembali
          </Link>
        }
      />

      {!user.divisionId ? (
        <Alert tone="warning" title="Akun belum memiliki divisi">
          Unggah dokumen memerlukan divisi pemilik. Hubungi Admin Kearsipan untuk melengkapi data
          akun Anda.
        </Alert>
      ) : categories.length === 0 ? (
        <Alert tone="warning" title="Tidak ada kategori yang diizinkan">
          Role Anda tidak memiliki kategori yang dapat diunggah. Hubungi Admin Kearsipan.
        </Alert>
      ) : (
        <UploadWizard
          categories={categories}
          divisions={allowedDivisions}
          picUsers={picUsers.map((pic) => ({
            id: pic.id,
            name: pic.name,
            divisionName: pic.division?.name ?? null,
          }))}
          role={user.role}
          defaultDivisionId={user.divisionId}
          confidentialityOptions={confidentialityOptions}
          maxBytes={MAX_UPLOAD_BYTES}
        />
      )}
    </div>
  );
}
