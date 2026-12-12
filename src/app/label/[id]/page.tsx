import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { documentScopeFor } from "@/lib/services/document-access";
import { qrDataUrl } from "@/lib/qr";
import { getAppBaseUrl } from "@/lib/utils/request";
import { formatDate } from "@/lib/utils/format";
import { PrintButton } from "@/components/physical/print-button";

export const metadata = { title: "Label QR Arsip" };
export const dynamic = "force-dynamic";

export default async function PhysicalLabelPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole(["ADMIN_KEARSIPAN", "MANAGER"]);
  const { id } = await params;

  const archive = await prisma.physicalArchive.findFirst({
    where: { AND: [{ id }, { deletedAt: null }, { document: documentScopeFor(user) }] },
    include: {
      document: { select: { docNumber: true, title: true } },
      box: {
        include: {
          shelf: {
            include: {
              cabinet: { include: { room: { include: { building: true } } } },
            },
          },
        },
      },
    },
  });

  if (!archive) notFound();

  const qr = await prisma.qrCode.findFirst({
    where: { entityType: "PHYSICAL_ARCHIVE", entityId: archive.id },
    select: { code: true },
  });
  if (!qr) notFound();

  const baseUrl = await getAppBaseUrl();
  const qrImage = await qrDataUrl(`${baseUrl}/scan/${qr.code}`);

  const location = archive.box
    ? [
        archive.box.shelf.cabinet.room.building.name,
        archive.box.shelf.cabinet.room.name,
        archive.box.shelf.cabinet.name,
        archive.box.shelf.name,
        archive.box.name,
      ].join(" › ")
    : "Belum ditempatkan";

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          href={`/physical/${archive.id}`}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-accent-blue"
        >
          <ArrowLeft className="size-3.5" /> Kembali ke arsip fisik
        </Link>
        <PrintButton />
      </div>

      <div className="rounded-xl border-2 border-navy-900 bg-white p-6 print:rounded-none print:border print:p-4">
        <div className="flex items-start justify-between gap-4 border-b border-navy-100 pb-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-teal">
              SIER-Vault · Arsip Fisik
            </p>
            <p className="mt-1 font-mono text-[17px] font-semibold text-navy-900">
              {archive.physicalCode}
            </p>
            <p className="mt-0.5 text-[12px] text-muted">{archive.document.docNumber}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrImage} alt={`QR ${archive.physicalCode}`} className="size-28 shrink-0" />
        </div>

        <div className="space-y-2 pt-4 text-[12px]">
          <div>
            <p className="text-[9.5px] font-semibold uppercase tracking-wide text-muted">Dokumen</p>
            <p className="font-medium text-navy-900">{archive.document.title}</p>
          </div>
          <div>
            <p className="text-[9.5px] font-semibold uppercase tracking-wide text-muted">Lokasi</p>
            <p className="text-navy-900">{location}</p>
          </div>
          <div className="flex justify-between gap-4 text-[10.5px] text-muted">
            <span>Kondisi: {archive.condition.replaceAll("_", " ")}</span>
            <span>Dicetak: {formatDate(new Date())}</span>
          </div>
        </div>
      </div>

      <p className="mt-3 text-center text-[11px] leading-relaxed text-muted print:hidden">
        Label berisi QR menuju <span className="font-mono">/scan/{qr.code}</span>. Setelah
        ditempel, scan QR untuk membuka detail arsip ini.
      </p>
    </div>
  );
}
