import type { LucideIcon } from "lucide-react";
import {
  Archive,
  BadgeCheck,
  Bell,
  CalendarClock,
  DatabaseBackup,
  FileBarChart2,
  FolderOpen,
  Handshake,
  LayoutDashboard,
  MapPin,
  ScrollText,
  Users,
} from "lucide-react";
import type { RoleCode } from "@/lib/auth/roles";

export type NavPhase = 1 | 2 | 3 | 4 | 5 | 6;

/** Tahap pembangunan yang sedang aktif. Chip hanya muncul untuk tahap berikutnya. */
export const CURRENT_PHASE: NavPhase = 5;

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: RoleCode[];
  /** Tahap pembangunan; ditampilkan sebagai chip bila > 1. */
  phase?: NavPhase;
};

export type NavGroup = { label: string; items: NavItem[] };

const ALL_ROLES: RoleCode[] = [
  "ADMIN_KEARSIPAN",
  "MANAGER",
  "HUKUM_BISNIS",
  "STAF_UMUM",
];

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Utama",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ALL_ROLES, phase: 1 },
      { href: "/documents", label: "Arsip Digital", icon: FolderOpen, roles: ALL_ROLES, phase: 2 },
      { href: "/physical", label: "Arsip Fisik", icon: Archive, roles: ALL_ROLES, phase: 3 },
      {
        href: "/locations",
        label: "Lokasi Penyimpanan",
        icon: MapPin,
        roles: ["ADMIN_KEARSIPAN"],
        phase: 3,
      },
    ],
  },
  {
    label: "Layanan",
    items: [
      { href: "/borrowings", label: "Peminjaman", icon: Handshake, roles: ALL_ROLES, phase: 3 },
      {
        href: "/approvals",
        label: "Persetujuan",
        icon: BadgeCheck,
        roles: ["ADMIN_KEARSIPAN", "MANAGER"],
        phase: 4,
      },
      {
        href: "/monitoring",
        label: "Monitoring Kontrak",
        icon: CalendarClock,
        roles: ["ADMIN_KEARSIPAN", "MANAGER", "HUKUM_BISNIS"],
        phase: 5,
      },
      {
        href: "/reports",
        label: "Laporan",
        icon: FileBarChart2,
        roles: ALL_ROLES,
        phase: 5,
      },
    ],
  },
  {
    label: "Sistem",
    items: [
      { href: "/notifications", label: "Notifikasi", icon: Bell, roles: ALL_ROLES, phase: 1 },
      {
        href: "/audit-logs",
        label: "Audit Log",
        icon: ScrollText,
        roles: ["ADMIN_KEARSIPAN", "MANAGER"],
        phase: 4,
      },
      {
        href: "/settings/users",
        label: "Pengguna",
        icon: Users,
        roles: ["ADMIN_KEARSIPAN"],
        phase: 2,
      },
      {
        href: "/settings/backup",
        label: "Backup & Data",
        icon: DatabaseBackup,
        roles: ["ADMIN_KEARSIPAN"],
        phase: 5,
      },
    ],
  },
];

export function navigationForRole(role: RoleCode): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => item.roles.includes(role)),
  })).filter((group) => group.items.length > 0);
}
