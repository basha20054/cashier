import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { getClientIp } from "@/lib/trial";

const WINDOW_MS = 15 * 60 * 1000;
/** Wrong passwords for one username from one network before that network is paused. */
const PER_USER_FROM_IP = 5;
/** Wrong passwords from one network across all usernames (guessing many accounts). */
const PER_IP = 20;

function ipKey(ip: string): string {
  const salt = process.env.SESSION_SECRET || process.env.AUTH_SECRET || "";
  return createHash("sha256").update(`login-ip:${salt}:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Failed sign-ins are counted per username AND network, so a stranger typing wrong passwords
 * pauses only their own attempts and cannot lock the real owner out of their account.
 */
export async function loginGuard() {
  const ip = ipKey(await getClientIp());
  const since = new Date(Date.now() - WINDOW_MS);
  return {
    async isBlocked(username: string): Promise<boolean> {
      const [forUser, forIp] = await Promise.all([
        db.activityLog.count({
          where: { action: "LOGIN_FAILED", entityId: username, createdAt: { gte: since }, details: { path: ["ip"], equals: ip } },
        }),
        db.activityLog.count({
          where: { action: "LOGIN_FAILED", createdAt: { gte: since }, details: { path: ["ip"], equals: ip } },
        }),
      ]);
      return forUser >= PER_USER_FROM_IP || forIp >= PER_IP;
    },
    async recordFailure(username: string, user: { id: string; branchId: string } | null) {
      await db.activityLog.create({
        data: {
          branchId: user?.branchId ?? null,
          userId: user?.id ?? null,
          action: "LOGIN_FAILED",
          entity: "auth",
          entityId: username,
          details: { ip },
        },
      });
    },
  };
}
