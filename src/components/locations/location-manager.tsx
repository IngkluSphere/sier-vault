"use client";

import { useState } from "react";
import {
  Archive,
  Boxes,
  Building2,
  DoorOpen,
  Layers,
  Pencil,
  Plus,
  Trash2,
  Warehouse,
  X,
} from "lucide-react";
import {
  createLocationAction,
  deleteLocationAction,
  updateLocationAction,
} from "@/lib/actions/locations";
import type { LocationType } from "@/lib/validations/location";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type LocationBox = {
  id: string;
  code: string;
  name: string;
  capacity: number;
  archiveCount: number;
};

export type LocationShelf = { id: string; code: string; name: string; boxes: LocationBox[] };
export type LocationCabinet = { id: string; code: string; name: string; shelves: LocationShelf[] };
export type LocationRoom = {
  id: string;
  code: string;
  name: string;
  floor: string | null;
  cabinets: LocationCabinet[];
};
export type LocationBuilding = {
  id: string;
  code: string;
  name: string;
  address: string | null;
  rooms: LocationRoom[];
};

type NodeData = {
  id: string;
  code: string;
  name: string;
  floor?: string | null;
  address?: string | null;
  capacity?: number;
};

type DialogState =
  | { mode: "create"; type: LocationType; parentId: string | null; parentName: string }
  | { mode: "edit"; type: LocationType; node: NodeData }
  | { mode: "delete"; type: LocationType; node: NodeData }
  | null;

const TYPE_LABELS: Record<LocationType, string> = {
  building: "Gedung",
  room: "Ruangan",
  cabinet: "Lemari",
  shelf: "Rak",
  box: "Boks",
};

function NodeActions({
  onCreate,
  onEdit,
  onDelete,
  createLabel,
}: {
  onCreate?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  createLabel?: string;
}) {
  return (
    <div className="flex items-center gap-1">
      {onCreate && createLabel ? (
        <Button type="button" size="sm" variant="outline" onClick={onCreate}>
          <Plus className="size-3.5" /> {createLabel}
        </Button>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={onEdit}
        aria-label="Edit"
        className="px-2"
      >
        <Pencil className="size-3.5" />
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={onDelete}
        aria-label="Hapus"
        className="px-2 text-danger hover:bg-red-50"
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}

export function LocationManager({ tree }: { tree: LocationBuilding[] }) {
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);

  function openCreate(type: LocationType, parentId: string | null, parentName: string) {
    setDialog({ mode: "create", type, parentId, parentName });
  }
  function openEdit(type: LocationType, node: NodeData) {
    setDialog({ mode: "edit", type, node });
  }
  function openDelete(type: LocationType, node: NodeData) {
    setDialog({ mode: "delete", type, node });
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button
          type="button"
          onClick={() => openCreate("building", null, "Perusahaan")}
          className="w-full sm:w-auto"
        >
          <Plus /> Tambah Gedung
        </Button>
      </div>

      {tree.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Warehouse className="size-8 text-muted" />
            <p className="text-[14px] font-semibold text-navy-900">Belum ada lokasi penyimpanan</p>
            <p className="max-w-md text-[12px] text-muted">
              Mulai dari satu Gedung, lalu tambahkan Ruangan → Lemari → Rak → Boks.
            </p>
            <Button type="button" onClick={() => openCreate("building", null, "Perusahaan")}>
              <Plus /> Tambah Gedung
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {tree.map((building) => (
        <Card key={building.id}>
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-50 text-navy-800">
                <Building2 className="size-4" />
              </span>
              <div className="min-w-0">
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {building.name}
                  <Badge variant="outline">{building.code}</Badge>
                </CardTitle>
                {building.address ? (
                  <p className="mt-0.5 text-[11.5px] text-muted">{building.address}</p>
                ) : null}
              </div>
            </div>
            <NodeActions
              createLabel="Ruangan"
              onCreate={() => openCreate("room", building.id, building.name)}
              onEdit={() => openEdit("building", building)}
              onDelete={() => openDelete("building", building)}
            />
          </CardHeader>
          <CardContent className="space-y-3">
            {building.rooms.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-[12px] text-muted">
                Belum ada ruangan di gedung ini.
              </p>
            ) : null}

            {building.rooms.map((room) => (
              <div key={room.id} className="rounded-lg border border-line bg-canvas/40 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <DoorOpen className="mt-0.5 size-4 text-accent-blue" />
                    <div>
                      <p className="text-[13px] font-semibold text-navy-900">{room.name}</p>
                      <p className="text-[10.5px] text-muted">
                        {room.code}
                        {room.floor ? ` · ${room.floor}` : ""}
                      </p>
                    </div>
                  </div>
                  <NodeActions
                    createLabel="Lemari"
                    onCreate={() => openCreate("cabinet", room.id, room.name)}
                    onEdit={() => openEdit("room", room)}
                    onDelete={() => openDelete("room", room)}
                  />
                </div>

                <div className="mt-2 space-y-2">
                  {room.cabinets.map((cabinet) => (
                    <div key={cabinet.id} className="rounded-lg border border-line bg-surface p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <Layers className="mt-0.5 size-4 text-teal" />
                          <div>
                            <p className="text-[12.5px] font-semibold text-navy-900">
                              {cabinet.name}
                            </p>
                            <p className="text-[10.5px] text-muted">{cabinet.code}</p>
                          </div>
                        </div>
                        <NodeActions
                          createLabel="Rak"
                          onCreate={() => openCreate("shelf", cabinet.id, cabinet.name)}
                          onEdit={() => openEdit("cabinet", cabinet)}
                          onDelete={() => openDelete("cabinet", cabinet)}
                        />
                      </div>

                      <div className="mt-2 space-y-2 pl-2">
                        {cabinet.shelves.map((shelf) => (
                          <div key={shelf.id} className="rounded-md border border-line p-2.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="flex items-start gap-2">
                                <Archive className="mt-0.5 size-3.5 text-muted" />
                                <div>
                                  <p className="text-[12px] font-medium text-navy-900">
                                    {shelf.name}
                                  </p>
                                  <p className="text-[10px] text-muted">{shelf.code}</p>
                                </div>
                              </div>
                              <NodeActions
                                createLabel="Boks"
                                onCreate={() => openCreate("box", shelf.id, shelf.name)}
                                onEdit={() => openEdit("shelf", shelf)}
                                onDelete={() => openDelete("shelf", shelf)}
                              />
                            </div>

                            <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                              {shelf.boxes.length === 0 ? (
                                <p className="text-[11px] text-muted">Belum ada boks.</p>
                              ) : null}
                              {shelf.boxes.map((box) => (
                                <div
                                  key={box.id}
                                  className="rounded-md border border-line bg-canvas/40 p-2"
                                >
                                  <div className="flex items-start justify-between gap-1">
                                    <div className="flex items-start gap-1.5">
                                      <Boxes className="mt-0.5 size-3.5 text-accent-blue" />
                                      <div>
                                        <p className="text-[11.5px] font-medium text-navy-900">
                                          {box.name}
                                        </p>
                                        <p className="text-[10px] text-muted">{box.code}</p>
                                      </div>
                                    </div>
                                    <div className="flex">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="px-1.5"
                                        onClick={() => openEdit("box", box)}
                                        aria-label={`Edit ${box.name}`}
                                      >
                                        <Pencil className="size-3" />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="px-1.5 text-danger hover:bg-red-50"
                                        onClick={() => openDelete("box", box)}
                                        aria-label={`Hapus ${box.name}`}
                                      >
                                        <Trash2 className="size-3" />
                                      </Button>
                                    </div>
                                  </div>
                                  <div className="mt-1 flex items-center gap-2 text-[10px] text-muted">
                                    <span className="tabular">
                                      {box.archiveCount}/{box.capacity} arsip
                                    </span>
                                    <span className="h-1 flex-1 overflow-hidden rounded-full bg-navy-50">
                                      <span
                                        className={
                                          box.archiveCount >= box.capacity
                                            ? "block h-full bg-danger"
                                            : "block h-full bg-teal"
                                        }
                                        style={{
                                          width: `${Math.min(100, Math.round((box.archiveCount / Math.max(1, box.capacity)) * 100))}%`,
                                        }}
                                      />
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                        {cabinet.shelves.length === 0 ? (
                          <p className="text-[11px] text-muted">Belum ada rak.</p>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  {room.cabinets.length === 0 ? (
                    <p className="text-[11px] text-muted">Belum ada lemari.</p>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      {dialog ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/40 p-4 backdrop-blur-sm sm:items-center"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) close();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="location-dialog-title"
            className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="location-dialog-title"
                className="font-display text-[15px] font-semibold text-navy-900"
              >
                {dialog.mode === "create"
                  ? `Tambah ${TYPE_LABELS[dialog.type]}`
                  : dialog.mode === "edit"
                    ? `Edit ${TYPE_LABELS[dialog.type]}`
                    : `Hapus ${TYPE_LABELS[dialog.type]}`}
              </h2>
              <button
                type="button"
                onClick={close}
                className="grid size-8 place-items-center rounded-lg text-muted hover:bg-navy-50"
                aria-label="Tutup dialog"
              >
                <X className="size-4" />
              </button>
            </div>

            {dialog.mode === "delete" ? (
              <form action={deleteLocationAction} className="mt-4 space-y-4">
                <input type="hidden" name="type" value={dialog.type} />
                <input type="hidden" name="id" value={dialog.node.id} />
                <p className="text-[12.5px] leading-relaxed text-muted">
                  Hapus <span className="font-medium text-navy-800">{dialog.node.name}</span> (
                  {dialog.node.code})? Lokasi yang masih memiliki isi akan ditolak server. Tindakan
                  ini tercatat di audit log.
                </p>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Button type="button" variant="outline" onClick={close}>
                    Batal
                  </Button>
                  <Button type="submit" variant="destructive">
                    <Trash2 /> Hapus
                  </Button>
                </div>
              </form>
            ) : (
              <form
                action={dialog.mode === "create" ? createLocationAction : updateLocationAction}
                className="mt-4 space-y-3"
              >
                <input type="hidden" name="type" value={dialog.type} />
                {dialog.mode === "create" ? (
                  <input type="hidden" name="parentId" value={dialog.parentId ?? ""} />
                ) : (
                  <input type="hidden" name="id" value={dialog.node.id} />
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="loc-code">Kode *</Label>
                  <Input
                    id="loc-code"
                    name="code"
                    required
                    maxLength={30}
                    defaultValue={dialog.mode === "edit" ? dialog.node.code : ""}
                    placeholder={dialog.type === "building" ? "GDA" : "R01"}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="loc-name">Nama *</Label>
                  <Input
                    id="loc-name"
                    name="name"
                    required
                    maxLength={120}
                    defaultValue={dialog.mode === "edit" ? dialog.node.name : ""}
                    placeholder={dialog.type === "building" ? "Gedung Arsip Pusat" : "Ruang Arsip Legal"}
                  />
                </div>

                {dialog.type === "building" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="loc-address">Alamat</Label>
                    <Input
                      id="loc-address"
                      name="address"
                      maxLength={300}
                      defaultValue={dialog.mode === "edit" ? (dialog.node.address ?? "") : ""}
                    />
                  </div>
                ) : null}

                {dialog.type === "room" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="loc-floor">Lantai</Label>
                    <Input
                      id="loc-floor"
                      name="floor"
                      maxLength={30}
                      defaultValue={dialog.mode === "edit" ? (dialog.node.floor ?? "") : ""}
                      placeholder="Lantai 2"
                    />
                  </div>
                ) : null}

                {dialog.type === "box" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="loc-capacity">Kapasitas arsip *</Label>
                    <Input
                      id="loc-capacity"
                      name="capacity"
                      type="number"
                      min={1}
                      max={500}
                      defaultValue={dialog.mode === "edit" ? (dialog.node.capacity ?? 25) : 25}
                    />
                  </div>
                ) : null}

                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  <Button type="button" variant="outline" onClick={close}>
                    Batal
                  </Button>
                  <Button type="submit">
                    <Plus /> Simpan
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
