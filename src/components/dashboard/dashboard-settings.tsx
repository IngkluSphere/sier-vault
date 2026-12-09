"use client";

import { useEffect, useRef, useState } from "react";
import { Check, SlidersHorizontal } from "lucide-react";
import {
  DASHBOARD_WIDGETS,
  DASHBOARD_WIDGET_COOKIE,
  type DashboardWidget,
} from "@/lib/dashboard-widgets";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

/** Pengaturan widget dashboard: pilihan disimpan di cookie & langsung berlaku. */
export function DashboardSettings({ visible }: { visible: DashboardWidget[] }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<DashboardWidget[]>(visible);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function toggle(key: DashboardWidget) {
    const next = selected.includes(key)
      ? selected.filter((item) => item !== key)
      : [...selected, key];
    setSelected(next);
    document.cookie = `${DASHBOARD_WIDGET_COOKIE}=${next.join(",")};path=/;max-age=31536000;SameSite=Lax`;
    // Reload penuh agar server merender ulang dengan cookie terbaru.
    window.location.reload();
  }

  return (
    <div className="relative" ref={containerRef}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <SlidersHorizontal /> Widget
      </Button>

      {open ? (
        <div
          role="menu"
          aria-label="Atur widget dashboard"
          className="absolute right-0 top-[calc(100%+6px)] z-30 w-56 rounded-xl border border-line bg-surface p-1.5 shadow-lg"
        >
          <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Tampilkan widget
          </p>
          {DASHBOARD_WIDGETS.map((widget) => {
            const active = selected.includes(widget.key);
            return (
              <button
                key={widget.key}
                type="button"
                role="menuitemcheckbox"
                aria-checked={active}
                onClick={() => toggle(widget.key)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-navy-800 transition-colors hover:bg-navy-50"
              >
                <span
                  className={cn(
                    "grid size-4 shrink-0 place-items-center rounded border",
                    active
                      ? "border-navy-900 bg-navy-900 text-white"
                      : "border-line bg-surface",
                  )}
                >
                  {active ? <Check className="size-3" /> : null}
                </span>
                {widget.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
