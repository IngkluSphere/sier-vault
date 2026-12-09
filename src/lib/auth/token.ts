import { SignJWT, jwtVerify } from "jose";
import type { RoleCode } from "./roles";

export const SESSION_COOKIE = "sier_session";
export const SESSION_MAX_AGE = 60 * 60 * 8; // 8 jam

export type SessionPayload = {
  sub: string;
  name: string;
  email: string;
  role: RoleCode;
  divisionId: string | null;
  divisionName: string | null;
};

function getKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "AUTH_SECRET belum diatur atau kurang dari 32 karakter. Periksa file .env",
    );
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setIssuer("sier-vault")
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(getKey());
}

export async function verifySession(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getKey(), {
      issuer: "sier-vault",
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string") return null;
    return {
      sub: payload.sub,
      name: String(payload.name ?? ""),
      email: String(payload.email ?? ""),
      role: payload.role as RoleCode,
      divisionId: (payload.divisionId as string | null) ?? null,
      divisionName: (payload.divisionName as string | null) ?? null,
    };
  } catch {
    return null;
  }
}
