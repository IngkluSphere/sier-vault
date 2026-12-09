"use client";

import { useState } from "react";
import { Trash2, TriangleAlert, X } from "lucide-react";
import { deletePhysicalAction } from "@/lib/actions/physical";
import { Button } from "@/components/ui/button";

export function DeletePhysicalButton({
  archiveId,
  code,
}: {
  archiveId: string;
  code: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Trash2 /> Hapus
      </Button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-navy-950/40 p-4 backdrop-blur-sm sm:items-center"
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-physical-title"
            className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl"
          >
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-red-50 text-danger">
                <TriangleAlert className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2
                  id="delete-physical-title"
                  className="font-display text-[15px] font-semibold text-navy-900"
                >
                  Hapus arsip fisik ini?
                </h2>
                <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                  <span className="font-medium text-navy-800">{code}</span> akan di-soft delete.
                  Dokumen digital tetap ada, tetapi lokasi fisik tidak lagi dilacak. Tindakan ini
                  tercatat di audit log.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-navy-50"
                aria-label="Tutup dialog"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <form action={deletePhysicalAction}>
                <input type="hidden" name="id" value={archiveId} />
                <Button type="submit" variant="destructive" className="w-full sm:w-auto">
                  <Trash2 /> Hapus arsip
                </Button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
