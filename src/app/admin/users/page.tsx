import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getBusinessConfig } from "@/lib/business";
import { fmtDateTime } from "@/lib/time";
import { getLang } from "@/lib/i18n-server";
import AppShell from "@/components/AppShell";
import AdminDashboardClient, {
  type AdminCodeView,
  type AdminReceiptView,
  type AdminShopView,
} from "./AdminDashboardClient";
import type { MarketerRow } from "./MarketersSection";
import "@/styles/admin.css";
import { listAllNotices } from "@/lib/notices";
import type { AdminNoticeRow } from "./NoticesSection";

export default async function UsersPage() {
  const admin = await requirePermission("users:manage");
  const lang = await getLang();

  const [subscribers, marketerUsers, codes, paymentRequests, sentNotices] = await Promise.all([
    db.user.findMany({
      where: { role: { in: ["ADMIN", "WAITER"] }, deleted: false },
      include: {
        branch: {
          select: {
            id: true,
            name: true,
            businessType: true,
            currency: true,
            isTrial: true,
            trialExpiresAt: true,
            subscriptionPlan: true,
            subscriptionEndDate: true,
            isActive: true,
          },
        },
        _count: { select: { invoices: true, logs: true } },
        logs: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
        // Only sessions still open: expired ones are not devices in use and only slow the page
        sessions: {
          where: { expiresAt: { gte: new Date() } },
          orderBy: { createdAt: "desc" },
          select: { id: true, deviceId: true, createdAt: true, expiresAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.user.findMany({
      where: { role: "FIELD_MARKETER", deleted: false },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, username: true, active: true, grants: true, createdAt: true },
    }),
    db.activationCode.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { usedByBranch: { select: { name: true } } },
    }),
    // The receipt photo (up to a few MB each) is not sent with the page: it loads on its own
    // from /api/admin/receipts/[id] when a receipt is opened.
    db.subscriptionPaymentRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        branchId: true,
        senderShopName: true,
        plan: true,
        billingCycle: true,
        paymentMethod: true,
        amountCents: true,
        note: true,
        status: true,
        createdAt: true,
        branch: { select: { name: true } },
      },
    }),
    listAllNotices().catch(() => []),
  ]);

  const nowDate = new Date();
  const nowMs = nowDate.getTime();
  const activeDevices = (u: (typeof subscribers)[number]) =>
    new Set(u.sessions.filter((x) => x.expiresAt >= nowDate).map((x) => x.deviceId ?? x.id)).size;

  const byBranch = new Map<string, typeof subscribers>();
  for (const u of subscribers) byBranch.set(u.branch.id, [...(byBranch.get(u.branch.id) ?? []), u]);

  const allShops: AdminShopView[] = [...byBranch.values()].map((users) => {
    const oldestFirst = [...users].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const main = oldestFirst.find((u) => u.role === "ADMIN") ?? oldestFirst[0];
    const members = [main, ...oldestFirst.filter((u) => u.id !== main.id)];
    const biz = getBusinessConfig(main.branch.businessType);
    const lastLog = main.logs[0]?.createdAt ?? null;
    const lastSess = main.sessions[0]?.createdAt ?? null;
    const lastUsed = lastLog && lastSess ? (lastLog > lastSess ? lastLog : lastSess) : (lastLog ?? lastSess);
    const trialDaysLeft =
      main.branch.isTrial && main.branch.trialExpiresAt
        ? Math.max(0, Math.ceil((main.branch.trialExpiresAt.getTime() - nowMs) / 86_400_000))
        : null;

    return {
      branchId: main.branch.id,
      branchName: main.branch.name,
      businessType: main.branch.businessType,
      businessLabel: biz.label,
      currency: main.branch.currency,
      isTrial: main.branch.isTrial,
      trialExpiresAtLabel: main.branch.trialExpiresAt ? fmtDateTime(main.branch.trialExpiresAt) : null,
      trialDaysLeft,
      subscriptionPlan: main.branch.subscriptionPlan,
      subscriptionEndLabel: main.branch.subscriptionEndDate ? fmtDateTime(main.branch.subscriptionEndDate) : null,
      mainUserId: main.id,
      mainName: main.name,
      mainUsername: main.username,
      mainActive: main.active,
      mainMaxDevices: main.maxDevices,
      mainActiveDevices: activeDevices(main),
      mainLogsCount: main._count.logs,
      createdAtMs: main.createdAt.getTime(),
      daysJoined: Math.max(0, Math.floor((nowMs - main.createdAt.getTime()) / 86_400_000)),
      lastUsedLabel: lastUsed ? fmtDateTime(lastUsed) : null,
      invoiceCount: members.reduce((sum, m) => sum + m._count.invoices, 0),
      canBeSeller: main.branch.businessType !== "DEBT_BOOK",
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        username: m.username,
        role: m.role === "WAITER" ? "WAITER" : "ADMIN",
        active: m.active,
        maxDevices: m.maxDevices,
        onlineDevices: activeDevices(m),
      })),
    };
  });

  const realShops = allShops.filter((s) => !s.isTrial);
  const trialShops = allShops.filter((s) => s.isTrial);

  const mapReceipt = (r: (typeof paymentRequests)[number]): AdminReceiptView => ({
    id: r.id,
    branchId: r.branchId,
    displayName: r.branch?.name ?? r.senderShopName ?? "عميل جديد",
    plan: r.plan,
    billingCycle: r.billingCycle,
    paymentMethod: r.paymentMethod,
    amountCents: r.amountCents,
    note: r.note,
    status: r.status,
    createdAtLabel: fmtDateTime(r.createdAt),
  });

  const pendingReceipts = paymentRequests.filter((r) => r.status === "PENDING").map(mapReceipt);
  const reviewedReceipts = paymentRequests.filter((r) => r.status !== "PENDING").map(mapReceipt);

  const codeViews: AdminCodeView[] = codes.map((c) => ({
    id: c.id,
    code: c.code,
    plan: c.plan,
    durationDays: c.durationDays,
    usedAt: c.usedAt ? c.usedAt.toISOString() : null,
    usedByName: c.usedByBranch?.name ?? null,
  }));

  const marketers: MarketerRow[] = marketerUsers.map((m) => ({
    id: m.id,
    name: m.name,
    username: m.username,
    active: m.active,
    grants: m.grants,
    createdAtLabel: fmtDateTime(m.createdAt),
  }));

  const noticeRows: AdminNoticeRow[] = sentNotices.map((n) => ({
    id: n.id,
    kind: n.kind,
    title: n.title,
    body: n.body,
    link: n.link,
    createdAtLabel: fmtDateTime(new Date(n.createdAt)),
    targetLabel: n.branchId ? `محل: ${n.branchName ?? ""}` : "كل المحلات",
  }));
  const noticeShops = allShops
    .map((s) => ({ id: s.branchId, name: s.branchName }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));

  return (
    <AppShell user={admin} title="إدارة المشتركين">
      <AdminDashboardClient
        lang={lang}
        realShops={realShops}
        trialShops={trialShops}
        pendingReceipts={pendingReceipts}
        reviewedReceipts={reviewedReceipts}
        codes={codeViews}
        marketers={marketers}
        notices={noticeRows}
        noticeShops={noticeShops}
      />
    </AppShell>
  );
}
