import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Data lokasi arsip untuk viewer 3D (SIER-Vault 3D).
 * Dilindungi token layanan (ARCHIVE_VIEW_TOKEN), bukan sesi pengguna,
 * karena dipanggil antar-aplikasi di server.
 */
type ArchiveNode = {
  physicalCode: string;
  document: {
    docNumber: string;
    title: string;
    category: string;
    status: string;
    confidentiality: string;
    availability: string;
    condition: string;
  };
};

type BoxNode = { code: string; name: string; capacity: number; archives: ArchiveNode[] };
type ShelfNode = { code: string; name: string; boxes: BoxNode[] };
type CabinetNode = { code: string; name: string; shelves: ShelfNode[] };
type RoomNode = { building: string; name: string; cabinets: CabinetNode[] };

export async function GET(request: Request) {
  const expected = process.env.ARCHIVE_VIEW_TOKEN;
  if (!expected || expected.length < 16) {
    return NextResponse.json(
      { error: "ARCHIVE_VIEW_TOKEN belum diatur di server." },
      { status: 503 },
    );
  }

  const header = request.headers.get("authorization") ?? "";
  if (header !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Tidak berwenang." }, { status: 401 });
  }

  // Seluruh hierarki lokasi (termasuk boks/gedung kosong) agar penambahan
  // di aplikasi utama langsung terlihat di viewer 3D.
  const buildings = await prisma.archiveBuilding.findMany({
    orderBy: { name: "asc" },
    include: {
      rooms: {
        orderBy: { name: "asc" },
        include: {
          cabinets: {
            orderBy: { code: "asc" },
            include: {
              shelves: {
                orderBy: { code: "asc" },
                include: {
                  boxes: {
                    where: { deletedAt: null },
                    orderBy: { code: "asc" },
                    include: {
                      archives: {
                        where: { deletedAt: null, document: { deletedAt: null } },
                        orderBy: { physicalCode: "asc" },
                        include: {
                          document: {
                            select: {
                              docNumber: true,
                              title: true,
                              status: true,
                              confidentiality: true,
                              category: { select: { name: true } },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const rooms: RoomNode[] = buildings.flatMap((building) =>
    building.rooms.map((room) => ({
      building: building.name,
      name: room.name,
      cabinets: room.cabinets.map((cabinet) => ({
        code: cabinet.code,
        name: cabinet.name,
        shelves: cabinet.shelves.map((shelf) => ({
          code: shelf.code,
          name: shelf.name,
          boxes: shelf.boxes.map((box) => ({
            code: box.code,
            name: box.name,
            capacity: box.capacity,
            archives: box.archives.map((archive) => ({
              physicalCode: archive.physicalCode,
              document: {
                docNumber: archive.document.docNumber,
                title: archive.document.title,
                category: archive.document.category.name,
                status: archive.document.status,
                confidentiality: archive.document.confidentiality,
                availability: archive.availability,
                condition: archive.condition,
              },
            })),
          })),
        })),
      })),
    })),
  );

  return NextResponse.json(
    {
      generatedAt: new Date().toISOString(),
      source: "SIER-Vault database",
      rooms,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
