import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * Select bawaan browser dengan gaya konsisten. Sengaja memakai elemen native
 * agar tetap ramah keyboard, pembaca layar, dan perangkat mobile tanpa
 * dependensi tambahan.
 */
const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <span className="relative block">
      <select
        ref={ref}
        className={cn(
          "h-10 w-full appearance-none rounded-[10px] border border-line bg-surface px-3 pr-9 text-sm text-ink shadow-[inset_0_1px_1px_rgba(15,23,42,0.02)] transition-colors",
          "focus-visible:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/20",
          "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70",
          "aria-invalid:border-danger aria-invalid:ring-danger/20",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
    </span>
  ),
);
Select.displayName = "Select";

export { Select };
