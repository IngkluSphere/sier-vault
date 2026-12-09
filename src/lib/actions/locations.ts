"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { LOCATION_LABELS } from "@/lib/services/archive";
import { writeAuditLog } from "@/lib/services/audit";
import { locationSchema, locationUpdateSchema, type LocationType } from "@/lib/validations/location";
import { getRequestContext } from "@/lib/utils/request";

function back(message: string, ok = false): never {
  const param = ok ? "notice" : "error";
  redirect(`/locations?${param}=${encodeURIComponent(message)}`);
}

function parentField(type: LocationType): "buildingId" | "roomId" | "cabinetId" | "shelfId" | null {
  if (type === "room") return "buildingId";
  if (type === "cabinet") return "roomId";
  if (type === "shelf") return "cabinetId";
  if (type === "box") return "shelfId";
  return null;
}

export async function createLocationAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN"]);

  const parsed = locationSchema.safeParse({
    type: formData.get("type"),
    parentId: formData.get("parentId"),
    code: formData.get("code"),
    name: formData.get("name"),
    floor: formData.get("floor"),
    address: formData.get("address"),
    capacity: formData.get("capacity"),
  });

  if (!parsed.success) back(parsed.error.issues[0]?.message ?? "Data lokasi tidak valid.");
  const input = parsed.data;

  const requestContext = await getRequestContext();
  let createdId = "";

  try {
    await prisma.$transaction(async (tx) => {
      let parentInfo: Record<string, unknown> = {};

      if (input.type === "building") {
        const company = await tx.company.findFirst({ orderBy: { createdAt: "asc" } });
        if (!company) throw new Error("Perusahaan belum tersedia.");
        const building = await tx.archiveBuilding.create({
          data: {
            companyId: company.id,
            code: input.code,
            name: input.name,
            address: input.address,
          },
        });
        createdId = building.id;
        parentInfo = { company: company.name };
      } else {
        const field = parentField(input.type);
        if (!field || !input.parentId) throw new Error("Induk lokasi wajib dipilih.");

        if (input.type === "room") {
          const parent = await tx.archiveBuilding.findUnique({ where: { id: input.parentId } });
          if (!parent) throw new Error("Gedung tidak ditemukan.");
          const room = await tx.archiveRoom.create({
            data: {
              buildingId: parent.id,
              code: input.code,
              name: input.name,
              floor: input.floor,
            },
          });
          createdId = room.id;
          parentInfo = { parent: parent.name };
        } else if (input.type === "cabinet") {
          const parent = await tx.archiveRoom.findUnique({ where: { id: input.parentId } });
          if (!parent) throw new Error("Ruangan tidak ditemukan.");
          const cabinet = await tx.archiveCabinet.create({
            data: { roomId: parent.id, code: input.code, name: input.name },
          });
          createdId = cabinet.id;
          parentInfo = { parent: parent.name };
        } else if (input.type === "shelf") {
          const parent = await tx.archiveCabinet.findUnique({ where: { id: input.parentId } });
          if (!parent) throw new Error("Lemari tidak ditemukan.");
          const shelf = await tx.archiveShelf.create({
            data: { cabinetId: parent.id, code: input.code, name: input.name },
          });
          createdId = shelf.id;
          parentInfo = { parent: parent.name };
        } else {
          const parent = await tx.archiveShelf.findUnique({ where: { id: input.parentId } });
          if (!parent) throw new Error("Rak tidak ditemukan.");
          const box = await tx.archiveBox.create({
            data: {
              shelfId: parent.id,
              code: input.code,
              name: input.name,
              capacity: input.capacity,
            },
          });
          createdId = box.id;
          parentInfo = { parent: parent.name };
        }
      }

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "LOCATION_CREATED",
          entityType: "ARCHIVE_LOCATION",
          entityId: createdId,
          description: `Menambahkan ${LOCATION_LABELS[input.type]} ${input.name} (${input.code})`,
          metadata: { type: input.type, code: input.code, ...parentInfo },
          ...requestContext,
        },
        tx,
      );
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      back("Kode lokasi sudah dipakai pada induk yang sama.");
    }
    back(error instanceof Error ? error.message : "Lokasi gagal dibuat.");
  }

  revalidatePath("/locations");
  back(`${LOCATION_LABELS[input.type]} ${input.name} ditambahkan.`, true);
}

export async function updateLocationAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN"]);

  const parsed = locationUpdateSchema.safeParse({
    type: formData.get("type"),
    id: formData.get("id"),
    code: formData.get("code"),
    name: formData.get("name"),
    floor: formData.get("floor"),
    address: formData.get("address"),
    capacity: formData.get("capacity"),
  });

  if (!parsed.success) back(parsed.error.issues[0]?.message ?? "Data lokasi tidak valid.");
  const input = parsed.data;

  const requestContext = await getRequestContext();

  try {
    await prisma.$transaction(async (tx) => {
      if (input.type === "building") {
        await tx.archiveBuilding.update({
          where: { id: input.id },
          data: { code: input.code, name: input.name, address: input.address },
        });
      } else if (input.type === "room") {
        await tx.archiveRoom.update({
          where: { id: input.id },
          data: { code: input.code, name: input.name, floor: input.floor },
        });
      } else if (input.type === "cabinet") {
        await tx.archiveCabinet.update({
          where: { id: input.id },
          data: { code: input.code, name: input.name },
        });
      } else if (input.type === "shelf") {
        await tx.archiveShelf.update({
          where: { id: input.id },
          data: { code: input.code, name: input.name },
        });
      } else {
        await tx.archiveBox.update({
          where: { id: input.id },
          data: { code: input.code, name: input.name, capacity: input.capacity },
        });
      }

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "LOCATION_UPDATED",
          entityType: "ARCHIVE_LOCATION",
          entityId: input.id,
          description: `Memperbarui ${LOCATION_LABELS[input.type]} ${input.name} (${input.code})`,
          metadata: { type: input.type, code: input.code },
          ...requestContext,
        },
        tx,
      );
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique constraint")) {
      back("Kode lokasi sudah dipakai pada induk yang sama.");
    }
    back("Lokasi gagal diperbarui.");
  }

  revalidatePath("/locations");
  back(`${LOCATION_LABELS[input.type]} ${input.name} diperbarui.`, true);
}

export async function deleteLocationAction(formData: FormData): Promise<void> {
  const user = await requireRole(["ADMIN_KEARSIPAN"]);
  const type = String(formData.get("type") ?? "") as LocationType;
  const id = String(formData.get("id") ?? "");
  const label = LOCATION_LABELS[type] ?? "Lokasi";

  if (!id || !LOCATION_LABELS[type]) back("Lokasi tidak valid.");

  const requestContext = await getRequestContext();

  try {
    await prisma.$transaction(async (tx) => {
      let name = "";

      if (type === "building") {
        const row = await tx.archiveBuilding.findUnique({
          where: { id },
          include: { _count: { select: { rooms: true } } },
        });
        if (!row) throw new Error("Gedung tidak ditemukan.");
        if (row._count.rooms > 0) throw new Error("Gedung masih memiliki ruangan.");
        name = row.name;
        await tx.archiveBuilding.delete({ where: { id } });
      } else if (type === "room") {
        const row = await tx.archiveRoom.findUnique({
          where: { id },
          include: { _count: { select: { cabinets: true } } },
        });
        if (!row) throw new Error("Ruangan tidak ditemukan.");
        if (row._count.cabinets > 0) throw new Error("Ruangan masih memiliki lemari.");
        name = row.name;
        await tx.archiveRoom.delete({ where: { id } });
      } else if (type === "cabinet") {
        const row = await tx.archiveCabinet.findUnique({
          where: { id },
          include: { _count: { select: { shelves: true } } },
        });
        if (!row) throw new Error("Lemari tidak ditemukan.");
        if (row._count.shelves > 0) throw new Error("Lemari masih memiliki rak.");
        name = row.name;
        await tx.archiveCabinet.delete({ where: { id } });
      } else if (type === "shelf") {
        const row = await tx.archiveShelf.findUnique({
          where: { id },
          include: { _count: { select: { boxes: true } } },
        });
        if (!row) throw new Error("Rak tidak ditemukan.");
        if (row._count.boxes > 0) throw new Error("Rak masih memiliki boks.");
        name = row.name;
        await tx.archiveShelf.delete({ where: { id } });
      } else {
        const row = await tx.archiveBox.findUnique({
          where: { id },
          include: { _count: { select: { archives: true } } },
        });
        if (!row) throw new Error("Boks tidak ditemukan.");
        const active = await tx.physicalArchive.count({ where: { boxId: id, deletedAt: null } });
        if (active > 0) throw new Error("Boks masih berisi arsip aktif.");
        name = row.name;
        if (row._count.archives > 0) {
          await tx.archiveBox.update({ where: { id }, data: { deletedAt: new Date() } });
        } else {
          await tx.archiveBox.delete({ where: { id } });
        }
      }

      await writeAuditLog(
        {
          actorId: user.id,
          actorLabel: user.email,
          action: "LOCATION_DELETED",
          entityType: "ARCHIVE_LOCATION",
          entityId: id,
          description: `Menghapus ${label} ${name}`,
          metadata: { type },
          ...requestContext,
        },
        tx,
      );
    });
  } catch (error) {
    back(error instanceof Error ? error.message : "Lokasi gagal dihapus.");
  }

  revalidatePath("/locations");
  back(`${label} dihapus.`, true);
}
