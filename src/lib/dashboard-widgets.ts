export const DASHBOARD_WIDGETS = [
  { key: "kpi", label: "KPI utama" },
  { key: "secondary", label: "Metrik sekunder" },
  { key: "charts", label: "Grafik" },
  { key: "activity", label: "Aktivitas terbaru" },
  { key: "integrity", label: "Status integritas" },
  { key: "notes", label: "Catatan operasional" },
] as const;

export type DashboardWidget = (typeof DASHBOARD_WIDGETS)[number]["key"];

export const DASHBOARD_WIDGET_COOKIE = "dash_widgets";

export function parseWidgets(value: string | undefined): DashboardWidget[] | null {
  if (!value) return null;
  const known = new Set(DASHBOARD_WIDGETS.map((widget) => widget.key));
  const parsed = value
    .split(",")
    .map((item) => item.trim())
    .filter((item): item is DashboardWidget => known.has(item as DashboardWidget));
  return parsed.length > 0 ? parsed : null;
}
