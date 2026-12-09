"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ExpiryDatum = { name: string; value: number; bucket: string };

const COLORS: Record<string, string> = {
  OVERDUE: "#dc2626",
  H30: "#d97706",
  H90: "#0ea5e9",
  IN_PROGRESS: "#14b8a6",
  RENEWED: "#16a34a",
  NONE: "#94a3b8",
};

export function ExpiryChart({ data }: { data: ExpiryDatum[] }) {
  if (data.length === 0) {
    return (
      <div className="grid h-[250px] place-items-center px-4 text-center text-[13px] text-muted">
        Belum ada kontrak termonitor.
      </div>
    );
  }

  return (
    <div className="h-[250px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 20, bottom: 0, left: 0 }}
          barCategoryGap={10}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={92}
            tick={{ fontSize: 11, fill: "#334155" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(14,165,233,0.06)" }}
            contentStyle={{
              borderRadius: 10,
              border: "1px solid #e2e8f0",
              fontSize: 12,
              boxShadow: "0 8px 24px rgba(10,31,68,0.08)",
            }}
            formatter={(value) => [`${value} dokumen`, "Jumlah"] as [string, string]}
          />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} maxBarSize={18}>
            {data.map((entry) => (
              <Cell key={entry.bucket} fill={COLORS[entry.bucket] ?? "#33629f"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
