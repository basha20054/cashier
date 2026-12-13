import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import type { Role } from "@/lib/permissions";
import type { BusinessType } from "@/lib/business";

export const SESSION_COOKIE = "cashier_session";
const TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Only a SHA-256 of the token is stored: a database leak cannot be replayed as logins.
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);
  await db.session.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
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
  username: string;
  role: Role;
  branchId: string;
  branchName: string;
  businessType: BusinessType;
  currency: string;
  grants: string[];
};

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { branch: { select: { name: true, businessType: true, currency: true } } } } },
  });
  if (!s || s.expiresAt < new Date() || !s.user.active || s.user.deleted) return null;
  const { id, name, username, role, branchId, grants, branch } = s.user;
  return {
    id,
    name,
    username,
    role,
    branchId,
    branchName: branch.name,
    businessType: branch.businessType,
    currency: branch.currency,
    grants,
  };
});

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}
