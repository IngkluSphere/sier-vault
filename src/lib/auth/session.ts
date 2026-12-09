import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, verifySession } from "./token";
import type { RoleCode } from "./roles";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: RoleCode;
  roleName: string;
  divisionId: string | null;
  divisionName: string | null;
};

/**
 * Sesi dibaca dari cookie bertanda tangan (JWT), lalu user diambil ulang
 * dari database. Ini memastikan perubahan role / penonaktifan akun langsung
 * berlaku tanpa menunggu token kedaluwarsa.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const payload = await verifySession(token);
  if (!payload) return null;

  const user = await prisma.user.findFirst({
    where: { id: payload.sub, isActive: true, deletedAt: null },
    include: { role: true, division: true },
  });
  if (!user) return null;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role.code as RoleCode,
    roleName: user.role.name,
    divisionId: user.divisionId,
    divisionName: user.division?.name ?? null,
  };
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireRole(roles: RoleCode[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/forbidden");
  return user;
}
