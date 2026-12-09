"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, Send, ShieldCheck } from "lucide-react";
import { registerAction, type RegisterState } from "@/lib/actions/registration";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initialState: RegisterState = { error: null };

const fieldClass =
  "h-10 rounded-none border-0 border-b border-line bg-transparent px-0 text-[13.5px] shadow-none transition-colors focus-visible:border-accent-blue focus-visible:ring-0";
const labelClass =
  "text-[11px] font-medium text-muted transition-colors group-focus-within:text-accent-blue";

export function RegisterForm() {
  const [state, formAction, isPending] = useActionState(registerAction, initialState);

  return (
    <div className="animate-fade-up mx-auto w-full max-w-[440px]">
      <div className="mb-6">
        <h2 className="font-display text-[24px] font-semibold tracking-tight text-navy-900">
          Buat akun
        </h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
          Isi data Anda. Admin Kearsipan akan memeriksa pendaftaran ini.
        </p>
      </div>

      {state.error ? (
        <Alert tone="danger" title="Pendaftaran gagal" className="mb-4">
          {state.error}
        </Alert>
      ) : null}

      <form action={formAction} className="space-y-5">
        <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
          <div className="group space-y-1 sm:col-span-2">
            <Label htmlFor="name" className={labelClass}>
              Nama lengkap
            </Label>
            <Input
              id="name"
              name="name"
              required
              minLength={3}
              maxLength={120}
              autoComplete="name"
              className={fieldClass}
              placeholder="Nama sesuai KTP"
            />
          </div>

          <div className="group space-y-1">
            <Label htmlFor="nik" className={labelClass}>
              NIK
            </Label>
            <Input
              id="nik"
              name="nik"
              required
              inputMode="numeric"
              pattern="\d{16}"
              maxLength={16}
              className={fieldClass}
              placeholder="16 digit"
            />
          </div>

          <div className="group space-y-1">
            <Label htmlFor="phone" className={labelClass}>
              No. HP
            </Label>
            <Input
              id="phone"
              name="phone"
              required
              inputMode="tel"
              maxLength={25}
              className={fieldClass}
              placeholder="081234567890"
            />
          </div>

          <div className="group space-y-1 sm:col-span-2">
            <Label htmlFor="email" className={labelClass}>
              Email
            </Label>
            <Input
              id="email"
              name="email"
              type="email"
              required
              maxLength={160}
              autoComplete="email"
              className={fieldClass}
              placeholder="nama@perusahaan.co.id"
            />
          </div>

          <div className="group space-y-1">
            <Label htmlFor="password" className={labelClass}>
              Kata sandi
            </Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className={fieldClass}
              placeholder="Min. 8 karakter"
            />
          </div>

          <div className="group space-y-1">
            <Label htmlFor="confirmPassword" className={labelClass}>
              Ulangi kata sandi
            </Label>
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              required
              autoComplete="new-password"
              className={fieldClass}
            />
          </div>
        </div>

        <p className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-muted">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          Kata sandi minimal 8 karakter dan memuat huruf serta angka.
        </p>

        <div className="rounded-lg border border-line bg-canvas/60 p-3 text-[11px] leading-relaxed text-muted">
          <p className="flex items-center gap-1.5 font-medium text-navy-900">
            <ShieldCheck className="size-3.5 text-teal" /> Setelah mendaftar
          </p>
          <p className="mt-1">
            Akun menunggu persetujuan Admin Kearsipan. Role awal <b>Staf Umum</b>; hanya Admin yang
            dapat mengubahnya.
          </p>
        </div>

        <Button
          type="submit"
          className="group relative w-full overflow-hidden rounded-full"
          size="lg"
          disabled={isPending}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-full"
          />
          {isPending ? (
            <>
              <Loader2 className="animate-spin" /> Mengirim…
            </>
          ) : (
            <>
              <Send /> Kirim pendaftaran
            </>
          )}
        </Button>

        <p className="text-center text-[11.5px] text-muted">
          Sudah punya akun?{" "}
          <Link
            href="/login"
            className="font-medium text-accent-blue underline-offset-2 hover:underline"
          >
            Masuk di sini
          </Link>
        </p>
      </form>
    </div>
  );
}
