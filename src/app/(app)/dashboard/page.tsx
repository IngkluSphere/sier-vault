import { cookies } from "next/headers";
import { requireUser } from "@/lib/auth/session";
import {
  DASHBOARD_WIDGETS,
  DASHBOARD_WIDGET_COOKIE,
  parseWidgets,
} from "@/lib/dashboard-widgets";
import { AdminDashboard } from "@/components/dashboard/admin-dashboard";
import { LegalDashboard } from "@/components/dashboard/legal-dashboard";
import { StaffDashboard } from "@/components/dashboard/staff-dashboard";

export const metadata = { title: "Dashboard" };

const RANGES = [30, 90, 180, 365];

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  const requested = params.range === undefined || params.range === "all" ? null : Number(params.range);
  const range = requested !== null && RANGES.includes(requested) ? requested : null;

  let content: React.ReactNode;

  if (user.role === "ADMIN_KEARSIPAN" || user.role === "MANAGER") {
    const cookieValue = (await cookies()).get(DASHBOARD_WIDGET_COOKIE)?.value;
    const widgets = parseWidgets(cookieValue) ?? DASHBOARD_WIDGETS.map((widget) => widget.key);
    content = <AdminDashboard user={user} range={range} widgets={widgets} />;
  } else if (user.role === "HUKUM_BISNIS") {
    content = <LegalDashboard user={user} />;
  } else {
    content = <StaffDashboard user={user} />;
  }

  return content;
}
