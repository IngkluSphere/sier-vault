import "server-only";
import { headers } from "next/headers";

export type RequestContext = {
  ipAddress: string | null;
  userAgent: string | null;
};

export async function getRequestContext(): Promise<RequestContext> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() ?? headerList.get("x-real-ip");

  return {
    ipAddress: ip ?? null,
    userAgent: headerList.get("user-agent")?.slice(0, 500) ?? null,
  };
}

/**
 * Basis URL aplikasi dari header request. Dipakai untuk isi QR Code agar
 * tautan bisa dibuka dari perangkat lain di jaringan yang sama.
 */
export async function getAppBaseUrl(): Promise<string> {
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  const proto = headerList.get("x-forwarded-proto") ?? "http";
  if (!host) return "http://localhost:3000";
  return `${proto}://${host}`;
}
