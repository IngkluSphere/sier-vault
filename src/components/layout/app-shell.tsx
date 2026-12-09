"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { CurrentUser } from "@/lib/auth/session";
import { MobileNav } from "./mobile-nav";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { AssistantMascot } from "@/components/assistant/assistant-mascot";

export function AppShell({
  user,
  unreadCount,
  children,
}: {
  user: CurrentUser;
  unreadCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = mobileMenuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh print:hidden lg:block">
        <Sidebar user={user} />
      </aside>

      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-navy-950/50 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu"
          />
          <div className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] shadow-2xl">
            <Sidebar
              user={user}
              showClose
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div className="flex min-h-dvh min-w-0 flex-col">
        <Topbar
          user={user}
          unreadCount={unreadCount}
          onOpenMenu={() => setMobileMenuOpen(true)}
        />
        <main className="min-w-0 flex-1 px-4 pb-24 pt-5 print:p-0 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6">
          <div key={pathname} className="animate-page-in mx-auto w-full max-w-[1400px]">
            {children}
          </div>
        </main>
        <MobileNav role={user.role} unreadCount={unreadCount} />
      </div>

      {/* Mengambang di kanan bawah dashboard; di luar wrapper beranimasi agar
          benar-benar fixed ke viewport (transform membuat containing block). */}
      {pathname === "/dashboard" ? <AssistantMascot /> : null}
    </div>
  );
}
