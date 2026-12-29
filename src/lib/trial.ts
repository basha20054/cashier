import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";

export const TRIAL_DAYS = 30;
export const TRIAL_DURATION_MS = TRIAL_DAYS * 24 * 60 * 60 * 1000;

export function hashDeviceClaim(deviceId: string): string {
  const salt = process.env.TRIAL_SECRET || process.env.DATABASE_URL || "cashier-trial-salt-v1";
  return createHash("sha256").update(`trial-device:${salt}:${deviceId.trim()}`).digest("hex");
}

function normalizeIp(raw: string): string {
  let ip = raw.trim();
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  // Strip port if IPv4:port
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(":")[0];
  }
  return ip.slice(0, 64);
}

export async function getClientIp(): Promise<string> {
  const h = await headers();
  const vercelForwarded = h.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0];
    if (first?.trim()) return normalizeIp(first);
  }
  const realIp = h.get("x-real-ip");
  if (realIp?.trim()) return normalizeIp(realIp);

  const forwarded = h.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0];
    if (first?.trim()) return normalizeIp(first);
  }
  return "127.0.0.1";
}

export async function getClientIpHash(): Promise<string> {
  const ip = await getClientIp();
  const salt = process.env.TRIAL_SECRET || process.env.DATABASE_URL || "cashier-trial-salt-v1";
  return createHash("sha256").update(`trial-ip:${salt}:${ip}`).digest("hex");
}
