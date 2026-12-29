import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import type { Role } from "@/lib/permissions";
import type { BusinessType } from "@/lib/business";

export const SESSION_COOKIE = "cashier_session";
export const DEVICE_COOKIE = "cashier_device_id";
const TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const DEVICE_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year

// Only a SHA-256 of the token is stored: a database leak cannot be replayed as logins.
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function getDeviceIdFromCookie(): Promise<string | null> {
  const existing = (await cookies()).get(DEVICE_COOKIE)?.value;
  return existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing) ? existing : null;
}

export async function getOrCreateDeviceId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get(DEVICE_COOKIE)?.value;
  if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
  const deviceId = randomBytes(16).toString("base64url");
  jar.set(DEVICE_COOKIE, deviceId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(Date.now() + DEVICE_TTL_MS),
  });
  return deviceId;
}

export async function createSession(userId: string, deviceId?: string) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + TTL_MS);
  await db.session.deleteMany({
    where: {
      userId,
      OR: [{ expiresAt: { lt: now } }, ...(deviceId ? [{ deviceId }] : [])],
    },
  });
  await db.session.create({ data: { userId, tokenHash: hashToken(token), deviceId: deviceId ?? null, expiresAt } });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export type SessionUser = {
  id: string;
  name: string;
  phone: string | null;
  username: string;
  role: Role;
  branchId: string;
  branchName: string;
  businessType: BusinessType;
  currency: string;
  grants: string[];
  isTrial: boolean;
  trialExpiresAt: string | null;
  createdAt: string;
};

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: {
          branch: { select: { name: true, businessType: true, currency: true, isTrial: true, trialExpiresAt: true } },
        },
      },
    },
  });
  const now = new Date();
  if (!s || s.expiresAt < now || !s.user.active || s.user.deleted) return null;
  if (s.user.branch.isTrial && (!s.user.branch.trialExpiresAt || s.user.branch.trialExpiresAt <= now)) {
    return null;
  }
  const { id, name, phone, username, role, branchId, grants, createdAt, branch } = s.user;
  return {
    id,
    name,
    phone: phone ?? null,
    username,
    role,
    branchId,
    branchName: branch.name,
    businessType: branch.businessType,
    currency: branch.currency,
    grants,
    isTrial: branch.isTrial,
    trialExpiresAt: branch.trialExpiresAt ? branch.trialExpiresAt.toISOString() : null,
    createdAt: createdAt.toISOString(),
  };
});

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}
