"use server";

import { cookies } from "next/headers";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/auth/password";
import { SESSION_COOKIE, SESSION_MAX_AGE, signSession } from "@/lib/auth/token";
import type { RoleCode } from "@/lib/auth/roles";
import { getCurrentUser } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validations/auth";
import { writeAuditLog } from "@/lib/services/audit";
import { getRequestContext } from "@/lib/utils/request";

export type LoginState = { error: string | null };

export async function loginAction(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data login tidak valid." };
  }

  const { email, password } = parsed.data;
  const nextPath = safeNextPath(formData.get("next"));
  const requestContext = await getRequestContext();

  const user = await prisma.user.findFirst({
    where: { email: email.toLowerCase(), deletedAt: null },
    include: { role: true, division: true },
  });

  if (!user) {
    await writeAuditLog({
      actorLabel: email,
      action: "LOGIN_FAILED",
      entityType: "USER",
      description: "Email tidak terdaftar",
      ...requestContext,
    });
    return { error: "Email atau kata sandi salah, atau akun tidak aktif." };
  }

  const passwordValid = await verifyPassword(password, user.passwordHash);
  if (!passwordValid) {
    await writeAuditLog({
      actorId: user.id,
      actorLabel: user.email,
      action: "LOGIN_FAILED",
      entityType: "USER",
      entityId: user.id,
      description: "Kata sandi salah",
      ...requestContext,
    });
    return { error: "Email atau kata sandi salah, atau akun tidak aktif." };
  }

  if (user.pendingApproval) {
    return {
      error: "Pendaftaran Anda masih menunggu persetujuan Admin Kearsipan.",
    };
  }

  if (!user.isActive) {
    await writeAuditLog({
      actorId: user.id,
      actorLabel: user.email,
      action: "LOGIN_FAILED",
      entityType: "USER",
      entityId: user.id,
      description: "Akun nonaktif mencoba masuk",
      ...requestContext,
    });
    return { error: "Email atau kata sandi salah, atau akun tidak aktif." };
  }

  const token = await signSession({
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role.code as RoleCode,
    divisionId: user.divisionId,
    divisionName: user.division?.name ?? null,
  });

  const cookieStore = await cookies();
  // Cookie "secure" hanya boleh dipasang di HTTPS. Di demo lokal (HTTP)
  // browser akan menolak cookie secure sehingga setiap menu memantul ke login.
  const headerList = await headers();
  const isHttps =
    (headerList.get("x-forwarded-proto") ?? "http").split(",")[0]?.trim() === "https";

  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  await writeAuditLog({
    actorId: user.id,
    actorLabel: user.email,
    action: "LOGIN",
    entityType: "USER",
    entityId: user.id,
    description: `Masuk sebagai ${user.role.name}`,
    ...requestContext,
  });

  redirect(nextPath);
}

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  const requestContext = await getRequestContext();

  if (user) {
    await writeAuditLog({
      actorId: user.id,
      actorLabel: user.email,
      action: "LOGOUT",
      entityType: "USER",
      entityId: user.id,
      description: "Keluar dari aplikasi",
      ...requestContext,
    });
  }

  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  redirect("/login?loggedOut=1");
}

function safeNextPath(value: FormDataEntryValue | null): string {
  const path = typeof value === "string" ? value : "";
  if (!path.startsWith("/") || path.startsWith("//")) return "/dashboard";
  if (path.startsWith("/login")) return "/dashboard";
  return path;
}
