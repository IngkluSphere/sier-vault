"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, FolderOpen, Handshake, LayoutDashboard } from "lucide-react";
import type { RoleCode } from "@/lib/auth/roles";
import { cn } from "@/lib/utils/cn";

const ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: "all" },
  { href: "/documents", label: "Arsip", icon: FolderOpen, roles: "all" },
  { href: "/borrowings", label: "Pinjam", icon: Handshake, roles: "all" },
  { href: "/notifications", label: "Notif", icon: Bell, roles: "all" },
] as const;

export function MobileNav({ role, unreadCount = 0 }: { role: RoleCode; unreadCount?: number }) {
  const pathname = usePathname();

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden lg:hidden"
      aria-label="Navigasi utama"
    >
      <ul className="grid grid-cols-4">
        {ITEMS.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium",
                  active ? "text-navy-900" : "text-muted",
                )}
              >
                <span className="relative">
                  <Icon className={cn("size-5", active && "text-accent-blue")} />
                  {item.href === "/notifications" && unreadCount > 0 ? (
                    <span className="absolute -right-2 -top-1.5 grid min-w-[15px] place-items-center rounded-full bg-danger px-1 text-[8.5px] font-semibold leading-[14px] text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  ) : null}
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <span className="sr-only">{role}</span>
    </nav>
  );
}
