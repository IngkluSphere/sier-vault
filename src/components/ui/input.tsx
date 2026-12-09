import * as React from "react";
import { cn } from "@/lib/utils/cn";

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        "flex h-10 w-full rounded-[10px] border border-line bg-surface px-3 py-2 text-sm text-ink shadow-[inset_0_1px_1px_rgba(15,23,42,0.02)] transition-colors",
        "placeholder:text-slate-400",
        "focus-visible:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue/20",
        "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-70",
        "aria-invalid:border-danger aria-invalid:ring-danger/20",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export { Input };
