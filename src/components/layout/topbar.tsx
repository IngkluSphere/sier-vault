"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
} from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { logoutAction } from "@/lib/actions/auth";
import { ThemeToggle } from "./theme-toggle";
import { cn } from "@/lib/utils/cn";

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/documents": "Arsip Digital",
  "/physical": "Arsip Fisik",
  "/locations": "Lokasi Penyimpanan",
  "/borrowings": "Peminjaman Dokumen",
  "/approvals": "Persetujuan Dokumen",
  "/monitoring": "Monitoring Kontrak",
  "/reports": "Laporan",
  "/notifications": "Notifikasi",
  "/audit-logs": "Audit Log",
  "/settings/users": "Manajemen Pengguna",
  "/settings/backup": "Backup & Data",
};

function pageTitle(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  const match = Object.keys(PAGE_TITLES).find((path) => pathname.startsWith(`${path}/`));
  return match ? PAGE_TITLES[match] : "SIER-Vault";
}


export function Topbar({
  user,
  unreadCount,
  onOpenMenu,
}: {
  user: CurrentUser;
  unreadCount: number;
  onOpenMenu: () => void;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    function handleClick(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur print:hidden supports-[backdrop-filter]:bg-surface/75 sm:px-6">
      <button
        type="button"
        onClick={onOpenMenu}
        className="grid size-10 place-items-center rounded-lg text-navy-800 hover:bg-navy-50 lg:hidden"
        aria-label="Buka menu"
      >
        <Menu className="size-5" />
      </button>

      <div className="min-w-0 flex-1">
        <p className="hidden text-[11px] font-medium uppercase tracking-wide text-muted sm:block">
          Ruang kerja
        </p>
        <h1 className="truncate font-display text-[15px] font-semibold text-navy-900 sm:text-base">
          {pageTitle(pathname)}
        </h1>
      </div>

      <ThemeToggle />

      <Link
        href="/notifications"
        className="relative grid size-10 place-items-center rounded-lg text-navy-800 hover:bg-navy-50"
        aria-label={`Notifikasi${unreadCount > 0 ? `, ${unreadCount} belum dibaca` : ""}`}
      >
        <Bell className="size-[18px]" />
        {unreadCount > 0 ? (
          <span className="absolute right-1.5 top-1.5 grid min-w-[16px] place-items-center rounded-full bg-danger px-1 text-[9px] font-semibold leading-4 text-white shadow-[0_0_0_3px_rgba(220,38,38,0.12)]">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </Link>

      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-1.5 hover:bg-navy-50 sm:pr-2"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <span className="grid size-8 place-items-center rounded-full bg-navy-900 text-[11px] font-semibold text-white">
            {initials(user.name)}
          </span>
          <span className="hidden min-w-0 text-left sm:block">
            <span className="block max-w-[140px] truncate text-[12.5px] font-medium text-navy-900">
              {user.name}
            </span>
            <span className="block max-w-[140px] truncate text-[10.5px] text-muted">
              {ROLE_LABELS[user.role]}
            </span>
          </span>
          <ChevronDown
            className={cn("hidden size-4 text-muted transition-transform sm:block", menuOpen && "rotate-180")}
          />
        </button>

        {menuOpen ? (
          <div
            role="menu"
            className="absolute right-0 top-[calc(100%+8px)] w-60 overflow-hidden rounded-xl border border-line bg-surface shadow-lg"
          >
            <div className="border-b border-line px-3.5 py-3">
              <p className="truncate text-[13px] font-semibold text-navy-900">{user.name}</p>
              <p className="truncate text-[11px] text-muted">{user.email}</p>
              <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-navy-50 px-2 py-0.5 text-[10px] font-medium text-navy-800">
                <ShieldCheck className="size-3" />
                {ROLE_LABELS[user.role]}
              </p>
            </div>

            <div className="p-1.5">
              <Link
                href="/notifications"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-navy-800 hover:bg-navy-50"
                role="menuitem"
              >
                <Bell className="size-4" /> Notifikasi
                {unreadCount > 0 ? (
                  <span className="ml-auto rounded-full bg-danger/10 px-1.5 text-[10px] font-semibold text-danger">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>
              {user.role === "ADMIN_KEARSIPAN" ? (
                <Link
                  href="/settings/users"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-navy-800 hover:bg-navy-50"
                  role="menuitem"
                >
                  <Settings className="size-4" /> Pengaturan pengguna
                </Link>
              ) : null}
            </div>

            <form action={logoutAction} className="border-t border-line p-1.5">
              <button
                type="submit"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] text-danger hover:bg-red-50"
                role="menuitem"
              >
                <LogOut className="size-4" /> Keluar
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </header>
  );
}
