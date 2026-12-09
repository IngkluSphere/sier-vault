"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, LogIn } from "lucide-react";
import { loginAction, type LoginState } from "@/lib/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const DEMO_ACCOUNTS = [
  {
    role: "Admin Kearsipan",
    email: "admin@sier-vault.test",
    password: "SierVault#2026",
  },
  {
    role: "Manager",
    email: "manager@sier-vault.test",
    password: "SierVault#2026",
  },
  {
    role: "Staf Umum",
    email: "staf@sier-vault.test",
    password: "SierVault#2026",
  },
];

const initialState: LoginState = { error: null };

export function LoginForm({
  nextPath,
  loggedOut,
  registered = false,
}: {
  nextPath: string;
  loggedOut: boolean;
  registered?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="animate-fade-up mx-auto w-full max-w-[380px]">
      <div className="mb-6">
        <h2 className="font-display text-[24px] font-semibold tracking-tight text-navy-900">
          Masuk ke akun Anda
        </h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
          Gunakan akun yang diberikan Admin Kearsipan.
        </p>
      </div>

      {registered ? (
        <Alert tone="success" title="Pendaftaran diterima" className="mb-4">
          Akun Anda menunggu persetujuan Admin Kearsipan sebelum dapat masuk.
        </Alert>
      ) : null}

      {loggedOut ? (
        <Alert tone="success" title="Anda telah keluar" className="mb-4">
          Sesi berakhir dengan aman. Silakan masuk kembali.
        </Alert>
      ) : null}

      {state.error ? (
        <Alert tone="danger" title="Gagal masuk" className="mb-4">
          {state.error}
        </Alert>
      ) : null}

      <form action={formAction} className="space-y-5">
        <input type="hidden" name="next" value={nextPath} />

        <div className="group space-y-1">
          <Label htmlFor="email" className="text-[11px] font-medium text-muted transition-colors group-focus-within:text-accent-blue">
            Email
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="nama@perusahaan.co.id"
            className="h-10 rounded-none border-0 border-b border-line bg-transparent px-0 text-[13.5px] shadow-none transition-colors focus-visible:border-accent-blue focus-visible:ring-0"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            aria-invalid={Boolean(state.error)}
          />
        </div>

        <div className="group space-y-1">
          <Label htmlFor="password" className="text-[11px] font-medium text-muted transition-colors group-focus-within:text-accent-blue">
            Kata sandi
          </Label>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              className="h-10 rounded-none border-0 border-b border-line bg-transparent px-0 pr-9 text-[13.5px] shadow-none transition-colors focus-visible:border-accent-blue focus-visible:ring-0"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              aria-invalid={Boolean(state.error)}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-0 top-1 grid size-8 place-items-center rounded-md text-muted transition-colors hover:text-navy-800"
              aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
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
              <Loader2 className="animate-spin" /> Memverifikasi…
            </>
          ) : (
            <>
              <LogIn /> Masuk
              <ArrowRight className="ml-auto size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
            </>
          )}
        </Button>

        <p className="flex items-start gap-1.5 text-[10.5px] leading-relaxed text-muted">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          Percobaan masuk dicatat di audit log beserta alamat IP dan perangkat.
        </p>
      </form>

      <div className="mt-6 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10.5px] text-muted">Akun demo:</span>
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.email}
              type="button"
              onClick={() => {
                setEmail(account.email);
                setPassword(account.password);
              }}
              className="animate-fade-up rounded-full border border-line bg-canvas/60 px-2.5 py-1 text-[10.5px] font-medium text-navy-800 transition-all duration-200 hover:-translate-y-px hover:border-navy-200 hover:bg-navy-50"
              style={{ animationDelay: `${120 + DEMO_ACCOUNTS.indexOf(account) * 70}ms` }}
            >
              {account.role}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[10.5px] text-muted">
          Kata sandi semua akun demo: <code className="text-navy-800">SierVault#2026</code>
        </p>
      </div>

      <p className="mt-5 text-center text-[11.5px] text-muted">
        Belum punya akun?{" "}
        <Link
          href="/register"
          className="font-medium text-accent-blue underline-offset-2 hover:underline"
        >
          Daftar akun
        </Link>
      </p>
    </div>
  );
}
