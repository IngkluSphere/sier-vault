"use client";

import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";

/**
 * Tombol submit yang otomatis nonaktif + menampilkan status saat form
 * diproses, sehingga aksi panjang tidak terasa "tidak bisa ditekan".
 */
export function SubmitButton({
  children,
  pendingLabel = "Memproses…",
  disabled,
  ...props
}: ButtonProps & { pendingLabel?: string }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" {...props} disabled={pending || disabled}>
      {pending ? (
        <>
          <Loader2 className="animate-spin" /> {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
