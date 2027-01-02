import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";

/**
 * Messages the platform owner sends from the admin dashboard (a new app version, news, a warning).
 * They are kept in the Setting table, so no database change is needed: a message to every shop is
 * stored on the owner's own shop under "notice-all:<id>", a message to one shop on that shop under
 * "notice:<id>".
 */
export type NoticeKind = "UPDATE" | "INFO" | "WARNING";
export type Notice = {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
  /** null for every shop */
  branchId: string | null;
  branchName?: string;
};

const ALL = "notice-all:";
const ONE = "notice:";
const KEEP_DAYS = 60;

function parse(key: string, value: string, branchId: string): Notice | null {
  try {
    const v = JSON.parse(value) as Partial<Notice>;
    const isAll = key.startsWith(ALL);
    const id = key.slice(isAll ? ALL.length : ONE.length);
    if (!id || !v.title || !v.createdAt) return null;
    const kind: NoticeKind = v.kind === "UPDATE" || v.kind === "WARNING" ? v.kind : "INFO";
    return {
      id,
      kind,
      title: String(v.title),
      body: String(v.body ?? ""),
      link: typeof v.link === "string" && /^https:\/\//i.test(v.link) ? v.link : null,
      createdAt: String(v.createdAt),
      branchId: isAll ? null : branchId,
    };
  } catch {
    return null;
  }
}

const fresh = (n: Notice) => Date.now() - new Date(n.createdAt).getTime() < KEEP_DAYS * 24 * 60 * 60 * 1000;

/** What one shop's people see: messages to every shop and messages to this shop, newest first. */
export async function listNoticesForBranch(branchId: string): Promise<Notice[]> {
  const rows = await db.setting.findMany({
    where: { OR: [{ key: { startsWith: ALL } }, { branchId, key: { startsWith: ONE } }] },
    select: { key: true, value: true, branchId: true },
    take: 200,
  });
  return rows
    .map((r) => parse(r.key, r.value, r.branchId))
    .filter((n): n is Notice => n !== null && fresh(n))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20);
}

/** Every message sent, for the admin dashboard. */
export async function listAllNotices(): Promise<Notice[]> {
  const rows = await db.setting.findMany({
    where: { OR: [{ key: { startsWith: ALL } }, { key: { startsWith: ONE } }] },
    select: { key: true, value: true, branchId: true, branch: { select: { name: true } } },
    take: 500,
  });
  return rows
    .map((r): Notice | null => {
      const n = parse(r.key, r.value, r.branchId);
      return n ? { ...n, branchName: n.branchId ? r.branch.name : undefined } : null;
    })
    .filter((n): n is Notice => n !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 50);
}

export async function createNotice(input: {
  ownerBranchId: string;
  targetBranchId: string | null;
  kind: NoticeKind;
  title: string;
  body: string;
  link: string | null;
}): Promise<void> {
  const id = randomUUID();
  const value = JSON.stringify({
    kind: input.kind,
    title: input.title,
    body: input.body,
    link: input.link,
    createdAt: new Date().toISOString(),
  });
  await db.setting.create({
    data: input.targetBranchId
      ? { branchId: input.targetBranchId, key: `${ONE}${id}`, value }
      : { branchId: input.ownerBranchId, key: `${ALL}${id}`, value },
  });
}

export async function deleteNotice(id: string): Promise<void> {
  await db.setting.deleteMany({ where: { key: { in: [`${ALL}${id}`, `${ONE}${id}`] } } });
}
