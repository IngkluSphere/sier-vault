import { LoginBackdrop } from "@/components/login/login-backdrop";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LogoMark } from "@/components/shared/logo";

function WaveSideShape({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 640"
      preserveAspectRatio="none"
      className={className}
      fill="currentColor"
    >
      <path d="M32 0H18C8 20 8 60 18 80C28 100 28 140 18 160C8 180 8 220 18 240C28 260 28 300 18 320C8 340 8 380 18 400C28 420 28 460 18 480C8 500 8 540 18 560C28 580 28 620 18 640H32V0Z" />
    </svg>
  );
}

/** Tepi bergelombang vertikal (desktop) antara panel biru dan panel form. */
function WaveSide() {
  return (
    <WaveSideShape className="pointer-events-none absolute right-0 top-0 hidden h-full w-7 translate-x-px text-surface lg:block" />
  );
}

/** Tepi bergelombang horizontal (mobile) di bawah panel biru. */
function WaveBottom() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 32"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 block h-7 w-full translate-y-px text-surface lg:hidden"
      fill="currentColor"
    >
      <path d="M0 14C20 4 40 4 60 14C80 24 100 24 120 14C140 4 160 4 180 14C200 24 220 24 240 14C260 4 280 4 300 14C320 24 340 24 360 14C380 4 396 6 400 12V32H0V14Z" />
    </svg>
  );
}

/**
 * Kerangka halaman autentikasi: kartu besar dengan panel brand biru
 * bergelombang di kiri (mobile: di atas) dan panel form putih.
 */
export function AuthShell({
  children,
  brandTitle = "Selamat datang di SIER-Vault",
  brandText = "Sistem manajemen arsip fisik dan digital untuk dokumen legal perusahaan.",
}: {
  children: React.ReactNode;
  brandTitle?: string;
  brandText?: string;
}) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#eef1f6] px-3 py-6 sm:px-6 sm:py-10">
      <div
        aria-hidden="true"
        className="animate-grid pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(10,31,68,0.10) 1px, transparent 0)",
          backgroundSize: "22px 22px",
          maskImage: "radial-gradient(ellipse at 50% 35%, black 25%, transparent 72%)",
        }}
      />
      <div
        aria-hidden="true"
        className="animate-float pointer-events-none absolute -left-24 top-10 size-72 rounded-full bg-accent/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 bottom-0 size-80 rounded-full bg-teal/10 blur-3xl"
      />

      <div className="animate-auth-card relative w-full max-w-[1040px]">
        <div className="overflow-hidden rounded-[26px] bg-surface shadow-[0_40px_100px_-50px_rgba(10,31,68,0.55)] ring-1 ring-navy-900/5 lg:grid lg:grid-cols-[0.92fr_1.08fr]">
          <section className="login-panel relative overflow-hidden bg-navy-900 px-7 pb-16 pt-8 text-white sm:px-10 lg:flex lg:min-h-[640px] lg:flex-col lg:justify-center lg:px-12 lg:pb-12">
            <LoginBackdrop />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 top-10 size-56 rounded-full bg-teal/20 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-16 bottom-4 size-48 rounded-full bg-accent/20 blur-3xl"
            />

            <span
              aria-hidden="true"
              className="animate-sparkle pointer-events-none absolute left-[18%] top-[6%] size-1 rounded-full bg-teal"
              style={{ animationDelay: "0.4s" }}
            />
            <span
              aria-hidden="true"
              className="animate-sparkle pointer-events-none absolute right-[14%] top-[38%] size-1.5 rounded-full bg-accent"
              style={{ animationDelay: "1.8s" }}
            />
            <span
              aria-hidden="true"
              className="animate-sparkle pointer-events-none absolute bottom-[12%] left-[32%] size-1 rounded-full bg-white/80"
              style={{ animationDelay: "3.1s" }}
            />

            <div className="relative">
              <div
                className="animate-fade-up relative grid size-14 place-items-center rounded-full bg-white shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)]"
                style={{ animationDelay: "80ms" }}
              >
                <span
                  aria-hidden="true"
                  className="animate-logo-ring absolute inset-0 rounded-full border border-teal/50"
                />
                <LogoMark className="size-8 text-navy-900" />
              </div>

              <h1
                className="animate-fade-up mt-7 max-w-[19rem] font-display text-[26px] font-semibold leading-[1.18] tracking-[-0.02em] sm:text-[30px]"
                style={{ animationDelay: "150ms" }}
              >
                {brandTitle}
              </h1>
              <p
                className="animate-fade-up mt-3 max-w-[21rem] text-[13px] leading-relaxed text-navy-200"
                style={{ animationDelay: "230ms" }}
              >
                {brandText}
              </p>

              <ul
                className="animate-fade-up mt-8 hidden max-w-[20rem] space-y-2.5 border-t border-white/10 pt-6 text-[12px] text-navy-100 lg:block"
                style={{ animationDelay: "310ms" }}
              >
                {[
                  "Arsip digital dengan OCR dan versi berkas",
                  "Lokasi fisik berjenjang sampai boks",
                  "Peminjaman asli dengan serah terima",
                  "Audit log ber-hash-chain",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-[6px] size-1 shrink-0 rounded-full bg-teal" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <p className="relative mt-8 hidden text-[10.5px] text-navy-400 lg:block">
              Prototipe demonstrasi · Surabaya Innovathon 2026
            </p>

            <WaveSide />
            <WaveBottom />
          </section>

          <section className="relative bg-surface px-6 py-8 sm:px-10 sm:py-10 lg:flex lg:flex-col lg:justify-center lg:px-12">
            <div className="absolute right-3 top-3">
              <ThemeToggle />
            </div>
            {children}
          </section>
        </div>

        <p className="mt-5 text-center text-[10.5px] text-slate-400">
          Sistem internal · aktivitas Anda tercatat di audit log
        </p>
      </div>
    </main>
  );
}
