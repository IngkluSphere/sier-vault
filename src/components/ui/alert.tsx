import * as React from "react";
import { AlertCircle, CheckCircle2, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils/cn";

const tones = {
  info: {
    wrapper: "border-sky-100 bg-sky-50 text-sky-900",
    icon: Info,
    iconColor: "text-sky-600",
  },
  success: {
    wrapper: "border-emerald-100 bg-emerald-50 text-emerald-900",
    icon: CheckCircle2,
    iconColor: "text-emerald-600",
  },
  warning: {
    wrapper: "border-amber-100 bg-amber-50 text-amber-900",
    icon: TriangleAlert,
    iconColor: "text-amber-600",
  },
  danger: {
    wrapper: "border-red-100 bg-red-50 text-red-900",
    icon: AlertCircle,
    iconColor: "text-red-600",
  },
} as const;

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: keyof typeof tones;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const config = tones[tone];
  const Icon = config.icon;

  return (
    <div
      role="alert"
      className={cn("flex gap-3 rounded-xl border p-3.5 text-[13px]", config.wrapper, className)}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", config.iconColor)} aria-hidden="true" />
      <div className="space-y-0.5">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className="leading-relaxed opacity-90">{children}</div> : null}
      </div>
    </div>
  );
}
