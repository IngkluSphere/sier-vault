"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Tombol cetak halaman (memakai dialog cetak browser). */
export function PrintButton({ label = "Cetak" }: { label?: string }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
      <Printer /> {label}
    </Button>
  );
}
