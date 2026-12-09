import { LogoMark } from "@/components/shared/logo";

/**
 * Loading singkat: hanya muncul bila halaman benar-benar lambat (> 0,45 dtk),
 * sehingga perpindahan tab yang cepat tidak menampilkan loading sama sekali.
 */
export default function AppLoading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="grid min-h-[60vh] place-items-center opacity-0 [animation:loader-appear_0.25s_ease-out_0.45s_forwards]"
    >
      <div className="flex flex-col items-center gap-3">
        <span className="relative grid size-14 place-items-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full border-2 border-navy-100"
          />
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-r-accent border-t-teal"
            style={{ animationDuration: "0.9s" }}
          />
          <LogoMark className="size-6 text-navy-900" />
        </span>
        <p className="text-[11.5px] font-medium tracking-wide text-muted">Memuat…</p>
      </div>
    </div>
  );
}
