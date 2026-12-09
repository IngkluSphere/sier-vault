import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { CountUp } from "./count-up";
import { Sparkline } from "./sparkline";

const tones = {
  navy: "bg-navy-50 text-navy-800",
  blue: "bg-sky-50 text-sky-700",
  teal: "bg-teal-50 text-teal-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-700",
  emerald: "bg-emerald-50 text-emerald-700",
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "navy",
  href,
  emphasis = false,
  trend,
  spark,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  tone?: keyof typeof tones;
  href?: string;
  emphasis?: boolean;
  /** Perubahan persen dibanding periode sebelumnya. */
  trend?: { value: number; label?: string };
  /** Deret angka untuk garis tren mini. */
  spark?: number[];
}) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-medium leading-snug text-muted">{label}</p>
        <span
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-lg transition-transform duration-300 group-hover:scale-105",
            tones[tone],
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p
        className={cn(
          "mt-3 font-display text-2xl font-semibold tracking-tight",
          emphasis ? "text-danger" : "text-navy-900",
        )}
      >
        {typeof value === "number" ? <CountUp value={value} /> : value}
      </p>
      {hint ? <p className="mt-1 text-[11px] leading-snug text-muted">{hint}</p> : null}
      {trend ? (
        <span
          className={cn(
            "mt-2 inline-flex w-fit items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
            trend.value >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700",
          )}
        >
          {trend.value >= 0 ? (
            <TrendingUp className="size-3" />
          ) : (
            <TrendingDown className="size-3" />
          )}
          {trend.value >= 0 ? "+" : ""}
          {trend.value}% {trend.label ?? "vs bulan lalu"}
        </span>
      ) : null}
      {spark && spark.length > 1 ? (
        <Sparkline data={spark} className="mt-3 text-accent-blue" />
      ) : null}
      {href ? (
        <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-medium text-accent-blue">
          Lihat detail <ArrowUpRight className="size-3" />
        </span>
      ) : null}
    </>
  );

  const className = cn(
    "group relative flex flex-col rounded-[var(--radius-card)] border border-line bg-surface p-4 transition-all duration-300",
    href &&
      "hover:-translate-y-0.5 hover:border-navy-200 hover:shadow-[0_14px_28px_-22px_rgba(10,31,68,0.5)]",
  );

  if (href) {
    return (
      <Link href={href} className={className}>
        {content}
      </Link>
    );
  }

  return <div className={className}>{content}</div>;
}
