import Link from "next/link";
import { Building2, Boxes, Layers, MapPin, Search } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatNumber } from "@/lib/utils/format";
import { LocationManager, type LocationBuilding } from "@/components/locations/location-manager";
import { PageHeader } from "@/components/shared/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Lokasi Penyimpanan" };
export const dynamic = "force-dynamic";

export default async function LocationsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string; q?: string }>;
}) {
  await requireRole(["ADMIN_KEARSIPAN"]);
  const query = await searchParams;
  const q = (query.q ?? "").trim().toLowerCase();

  const [buildings, boxCount, archiveCount] = await Promise.all([
    prisma.archiveBuilding.findMany({
      orderBy: { name: "asc" },
      include: {
        rooms: {
          orderBy: { name: "asc" },
          include: {
            cabinets: {
              orderBy: { name: "asc" },
              include: {
                shelves: {
                  orderBy: { name: "asc" },
                  include: {
                    boxes: {
                      where: { deletedAt: null },
                      orderBy: { name: "asc" },
                      include: {
                        archives: { where: { deletedAt: null }, select: { id: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.archiveBox.count({ where: { deletedAt: null } }),
    prisma.physicalArchive.count({ where: { deletedAt: null } }),
  ]);

  const tree: LocationBuilding[] = buildings.map((building) => ({
    id: building.id,
    code: building.code,
    name: building.name,
    address: building.address,
    rooms: building.rooms.map((room) => ({
      id: room.id,
      code: room.code,
      name: room.name,
      floor: room.floor,
      cabinets: room.cabinets.map((cabinet) => ({
        id: cabinet.id,
        code: cabinet.code,
        name: cabinet.name,
        shelves: cabinet.shelves.map((shelf) => ({
          id: shelf.id,
          code: shelf.code,
          name: shelf.name,
          boxes: shelf.boxes.map((box) => ({
            id: box.id,
            code: box.code,
            name: box.name,
            capacity: box.capacity,
            archiveCount: box.archives.length,
          })),
        })),
      })),
    })),
  }));

  const roomCount = tree.reduce((sum, building) => sum + building.rooms.length, 0);
  const shelfCount = tree.reduce(
    (sum, building) =>
      sum +
      building.rooms.reduce(
        (roomSum, room) =>
          roomSum + room.cabinets.reduce((cabSum, cabinet) => cabSum + cabinet.shelves.length, 0),
        0,
      ),
    0,
  );

  // Pencarian lokal: tampilkan node yang cocok beserta induknya agar
  // hierarki tetap terbaca. Statistik di atas tetap memakai data penuh.
  const match = (value: string | null | undefined) =>
    (value ?? "").toLowerCase().includes(q);

  const filteredTree = q
    ? tree
        .map((building) => {
          const rooms = building.rooms
            .map((room) => {
              const cabinets = room.cabinets
                .map((cabinet) => {
                  const shelves = cabinet.shelves
                    .map((shelf) => ({
                      ...shelf,
                      boxes: shelf.boxes.filter(
                        (box) => match(box.code) || match(box.name),
                      ),
                    }))
                    .filter(
                      (shelf) =>
                        shelf.boxes.length > 0 || match(shelf.code) || match(shelf.name),
                    );
                  return { ...cabinet, shelves };
                })
                .filter(
                  (cabinet) =>
                    cabinet.shelves.length > 0 ||
                    match(cabinet.code) ||
                    match(cabinet.name),
                );
              return { ...room, cabinets };
            })
            .filter(
              (room) =>
                room.cabinets.length > 0 ||
                match(room.code) ||
                match(room.name) ||
                match(room.floor),
            );
          return { ...building, rooms };
        })
        .filter(
          (building) =>
            building.rooms.length > 0 ||
            match(building.code) ||
            match(building.name) ||
            match(building.address),
        )
    : tree;

  return (
    <div>
      <PageHeader
        title="Lokasi Penyimpanan"
        description="Kelola hierarki lokasi arsip fisik: Gedung → Ruangan → Lemari → Rak → Boks. Setiap perubahan tercatat di audit log."
      />

      {query.notice ? (
        <Alert tone="success" title="Berhasil" className="mb-4">
          {query.notice}
        </Alert>
      ) : null}
      {query.error ? (
        <Alert tone="danger" title="Tindakan gagal" className="mb-4">
          {query.error}
        </Alert>
      ) : null}

      {q ? (
        <Alert tone="info" title="Hasil pencarian" className="mb-4">
          Menampilkan lokasi yang cocok dengan &quot;{query.q}&quot; beserta induknya.{" "}
          <Link href="/locations" className="font-medium text-accent-blue underline-offset-2 hover:underline">
            Tampilkan semua
          </Link>
        </Alert>
      ) : null}

      <Card className="mb-4">
        <CardContent className="p-4">
          <form action="/locations" method="get" className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <Input
                name="q"
                defaultValue={query.q ?? ""}
                placeholder="Cari gedung, ruangan, rak, atau boks…"
                className="pl-9"
                aria-label="Cari lokasi penyimpanan"
              />
            </div>
            <Button type="submit">
              <Search className="size-4" /> Cari
            </Button>
            {q ? (
              <Link href="/locations" className="inline-flex h-10 items-center justify-center rounded-[10px] border border-line px-4 text-[13px] font-medium text-muted hover:bg-navy-50">
                Reset
              </Link>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <section className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Gedung", value: tree.length, icon: Building2, tone: "bg-navy-50 text-navy-800" },
          { label: "Ruangan", value: roomCount, icon: MapPin, tone: "bg-sky-50 text-sky-700" },
          { label: "Rak", value: shelfCount, icon: Layers, tone: "bg-teal-50 text-teal-700" },
          { label: "Boks / arsip", value: `${formatNumber(boxCount)} / ${formatNumber(archiveCount)}`, icon: Boxes, tone: "bg-amber-50 text-amber-700" },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <span className={`grid size-9 place-items-center rounded-lg ${stat.tone}`}>
                <stat.icon className="size-4" />
              </span>
              <div>
                <p className="text-[11px] text-muted">{stat.label}</p>
                <p className="font-display text-lg font-semibold text-navy-900 tabular">
                  {stat.value}
                </p>
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      {q && filteredTree.length === 0 ? (
        <Alert tone="warning" title="Tidak ada lokasi yang cocok">
          Tidak ada gedung, ruangan, rak, atau boks yang cocok dengan &quot;{query.q}&quot;.{" "}
          <Link href="/locations" className="font-medium text-accent-blue underline-offset-2 hover:underline">
            Tampilkan semua
          </Link>
        </Alert>
      ) : (
        <LocationManager tree={filteredTree} />
      )}
    </div>
  );
}
