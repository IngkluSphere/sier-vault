"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import type { CurrentUser } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { cn } from "@/lib/utils/cn";
import { LogoMark } from "@/components/shared/logo";
import { CURRENT_PHASE, navigationForRole } from "./nav-config";

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15">
        <LogoMark className="size-7" />
      </div>
      {compact ? null : (
        <div className="min-w-0">
          <p className="truncate font-display text-[15px] font-semibold tracking-tight text-white">
            SIER-Vault
          </p>
          <p className="truncate text-[10.5px] text-navy-300">Arsip & Aset Legal</p>
        </div>
      )}
    </div>
  );
}

export function Sidebar({
  user,
  onNavigate,
  showClose = false,
}: {
  user: CurrentUser;
  onNavigate?: () => void;
  showClose?: boolean;
}) {
  const pathname = usePathname();
  const groups = navigationForRole(user.role);

  return (
    <div className="flex h-full flex-col bg-navy-900 text-white">
      <div className="flex h-16 items-center justify-between px-5">
        <Link href="/dashboard" onClick={onNavigate} aria-label="SIER-Vault — Dashboard">
          <BrandMark />
        </Link>
        {showClose ? (
          <button
            type="button"
            onClick={onNavigate}
            className="grid size-9 place-items-center rounded-lg text-navy-200 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Tutup menu"
          >
            <X className="size-5" />
          </button>
        ) : null}
      </div>

      <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group.label} className="mt-4 first:mt-1">
            <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-400">
              {group.label}
            </p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-all duration-200",
                        active
                          ? "bg-white/10 font-medium text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                          : "text-navy-200 hover:translate-x-0.5 hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      {active ? (
                        <span
                          aria-hidden="true"
                          className="absolute -left-3 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-teal"
                        />
                      ) : null}
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          active ? "text-teal" : "text-navy-300 group-hover:text-teal",
                        )}
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.phase && item.phase > CURRENT_PHASE ? (
                        <span className="rounded border border-white/10 bg-white/5 px-1 py-px text-[9px] font-medium text-navy-200">
                          T{item.phase}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="rounded-lg bg-white/[0.04] p-3">
          <p className="truncate text-[12.5px] font-medium text-white">{user.name}</p>
          <p className="mt-0.5 truncate text-[11px] text-navy-300">{ROLE_LABELS[user.role]}</p>
          <p className="mt-2 flex items-center gap-1.5 text-[10px] text-navy-400">
            <span className="size-1.5 rounded-full bg-teal" />
            Sesi aman · MVP v0.1
          </p>
        </div>
      </div>
    </div>
  );
}
