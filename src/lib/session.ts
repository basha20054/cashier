import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import type { Role } from "@/lib/permissions";
import type { BusinessType } from "@/lib/business";
import { computeSubscriptionStatus, type SubscriptionState } from "@/lib/subscription";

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
  sessionId: string;
  name: string;
  phone: string | null;
  username: string;
  role: Role;
  baseRole: Role;
  branchId: string;
  branchName: string;
  businessType: BusinessType;
  currency: string;
  grants: string[];
  isTrial: boolean;
  trialExpiresAt: string | null;
  createdAt: string;
  /** false once the subscription is past its grace period: the shop can still sign in and read, but not sell. */
  canSell: boolean;
  subscriptionState: SubscriptionState;
  isMarketerSession?: boolean;
  marketerCanAdmin?: boolean;
  marketerCanStaff?: boolean;
};

export function marketerCanAccessBranch(_grants: readonly string[], _branchId: string): boolean {
  // Marketers are strictly restricted to their own isolated demo branch and can never access subscriber branches.
  void _grants;
  void _branchId;
  return false;
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const s = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: {
          branch: {
            select: {
              name: true,
              businessType: true,
              currency: true,
              isTrial: true,
              trialExpiresAt: true,
              isActive: true,
              subscriptionPlan: true,
              subscriptionEndDate: true,
            },
          },
        },
      },
    },
  });
  const now = new Date();
  if (!s || s.expiresAt < now || !s.user.active || s.user.deleted) return null;

  const { id, name, phone, username, role, branchId, grants, createdAt, branch } = s.user;

  if (role === "FIELD_MARKETER") {
    const canAdmin = grants.includes("marketer:view_admin");
    const canStaff = grants.includes("marketer:view_staff");

    // Marketer may ONLY view their own isolated demo branch (zero real ADMIN/WAITER/SUPER_ADMIN users).
    if (s.activeBranchId && s.activeBranchId === branchId) {
      const nonMarketerCount = await db.user.count({
        where: { branchId: s.activeBranchId, role: { not: "FIELD_MARKETER" } },
      });
      const targetBranch =
        nonMarketerCount === 0
          ? await db.branch.findUnique({
              where: { id: s.activeBranchId },
              select: { id: true, name: true, businessType: true, currency: true, isTrial: true, trialExpiresAt: true, isActive: true },
            })
          : null;
      if (targetBranch && targetBranch.isActive) {
        const requestedAdmin = s.activeViewRole === "ADMIN";
        const effectiveRole: Role = requestedAdmin && canAdmin
          ? "ADMIN"
          : canStaff
            ? "WAITER"
            : canAdmin
              ? "ADMIN"
              : "FIELD_MARKETER";
        return {
          id,
          sessionId: s.id,
          name,
          phone: phone ?? null,
          username,
          role: effectiveRole,
          baseRole: "FIELD_MARKETER",
          branchId: targetBranch.id,
          branchName: targetBranch.name,
          businessType: targetBranch.businessType,
          currency: targetBranch.currency,
          grants: [],
          isTrial: false,
          trialExpiresAt: null,
          createdAt: createdAt.toISOString(),
          canSell: true,
          subscriptionState: "ACTIVE",
          isMarketerSession: true,
          marketerCanAdmin: canAdmin,
          marketerCanStaff: canStaff,
        };
      }
    }

    return {
      id,
      sessionId: s.id,
      name,
      phone: phone ?? null,
      username,
      role: "FIELD_MARKETER",
      baseRole: "FIELD_MARKETER",
      branchId,
      branchName: "حساب عرض تجريبي",
      businessType: branch.businessType,
      currency: branch.currency,
      grants: [],
      isTrial: false,
      trialExpiresAt: null,
      createdAt: createdAt.toISOString(),
      canSell: true,
      subscriptionState: "ACTIVE",
      isMarketerSession: true,
      marketerCanAdmin: canAdmin,
      marketerCanStaff: canStaff,
    };
  }

  if (branch.isTrial && (!branch.trialExpiresAt || branch.trialExpiresAt <= now)) {
    return null;
  }
  // A shop the platform owner suspended cannot use the site at all.
  if (role !== "SUPER_ADMIN" && !branch.isActive) {
    return null;
  }
  const sub =
    role === "SUPER_ADMIN"
      ? null
      : computeSubscriptionStatus(
          {
            isActive: branch.isActive,
            isTrial: branch.isTrial,
            trialExpiresAt: branch.trialExpiresAt,
            subscriptionPlan: branch.subscriptionPlan,
            subscriptionEndDate: branch.subscriptionEndDate,
          },
          now.getTime(),
        );
  return {
    id,
    sessionId: s.id,
    name,
    phone: phone ?? null,
    username,
    role,
    baseRole: role,
    branchId,
    branchName: branch.name,
    businessType: branch.businessType,
    currency: branch.currency,
    grants,
    isTrial: branch.isTrial,
    trialExpiresAt: branch.trialExpiresAt ? branch.trialExpiresAt.toISOString() : null,
    createdAt: createdAt.toISOString(),
    canSell: sub ? sub.canCreateInvoices : true,
    subscriptionState: sub ? sub.state : "ACTIVE",
  };
});

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}
