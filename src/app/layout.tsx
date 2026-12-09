import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "SIER-Vault — Manajemen Arsip & Aset Legal",
    template: "%s · SIER-Vault",
  },
  description:
    "Sistem manajemen arsip fisik dan digital terintegrasi: OCR, QR Code, peminjaman dokumen asli, verifikasi integritas, dan monitoring kontrak.",
  applicationName: "SIER-Vault",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a1f44",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      className={`${inter.variable} ${jakarta.variable}`}
      suppressHydrationWarning
    >
      <body>
        <script
          // Terapkan tema sebelum render agar tidak berkedip.
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('sier-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}})();",
          }}
        />
        {children}
        <Toaster richColors closeButton position="top-right" />
      </body>
    </html>
  );
}
