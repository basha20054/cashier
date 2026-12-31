import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { loginGuard } from "@/lib/login-guard";
import { DUMMY_HASH, verifyPassword } from "@/lib/password";
import { loadBranchSnapshot, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { signSubscriptionPayload } from "@/lib/subscription";

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const MOBILE_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 1 year offline-friendly mobile token

const schema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(50),
  password: z.string().min(1).max(200),
  deviceId: z.string().trim().min(6).max(80).optional(),
});

export function OPTIONS() {
  return mobileOptions();
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return mobileJson({ error: "طلب غير صالح" }, 400);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return mobileJson({ error: "أدخل اسم المستخدم وكلمة المرور" }, 400);
  }
  const { username, password } = parsed.data;
  const deviceId = parsed.data.deviceId || `mob-${randomBytes(8).toString("hex")}`;

  // Brute-force guard: per username and network, so a stranger cannot lock the owner out.
  const guard = await loginGuard();
  if (await guard.isBlocked(username)) {
    return mobileJson({ error: "محاولات كثيرة. حاول بعد 15 دقيقة" }, 429);
  }

  const user = await db.user.findUnique({
    where: { username },
    include: {
      branch: {
        select: {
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
    },
  });
  const passwordOk = await verifyPassword(user?.passwordHash ?? DUMMY_HASH, password);
  if (!user || !user.active || user.deleted || !passwordOk) {
    await guard.recordFailure(username, user ? { id: user.id, branchId: user.branchId } : null);
    return mobileJson({ error: "اسم المستخدم أو كلمة المرور غير صحيحة" }, 401);
  }

  if (user.role === "SUPER_ADMIN") {
    return mobileJson({ error: "حساب المدير العام يُدار من لوحة الويب (/admin/users)" }, 403);
  }

  if (user.role !== "FIELD_MARKETER" && !user.branch.isActive) {
    return mobileJson({ error: "هذا الحساب موقوف. تواصل مع الإدارة لإعادة تفعيله.", code: "ACCOUNT_SUSPENDED" }, 403);
  }

  const now = new Date();
  const activeSessions = await db.session.findMany({
    where: { userId: user.id, expiresAt: { gte: now } },
    select: { id: true, deviceId: true },
  });
  const otherDevices = new Set(
    activeSessions.filter((s) => s.deviceId !== deviceId).map((s) => s.deviceId ?? s.id),
  );
  if (otherDevices.size >= user.maxDevices) {
    return mobileJson(
      { error: `تم الوصول للحد الأقصى للأجهزة المسموح بها لهذا الحساب (${user.maxDevices}). تواصل مع المدير.` },
      403,
    );
  }

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + MOBILE_SESSION_TTL_MS);

  await db.session.deleteMany({
    where: { userId: user.id, OR: [{ expiresAt: { lt: now } }, { deviceId }] },
  });
  await db.session.create({
    data: { userId: user.id, tokenHash: hashToken(token), deviceId, expiresAt },
  });
  await db.activityLog.create({
    data: { branchId: user.branchId, userId: user.id, action: "MOBILE_LOGIN", entity: "auth", entityId: username },
  });

  // Field marketers ONLY get an isolated local offline demo account — zero access to real subscriber data.
  if (user.role === "FIELD_MARKETER") {
    const canAdmin = user.grants.includes("marketer:view_admin");
    const canStaff = user.grants.includes("marketer:view_staff");
    const demoAccountId = `marketer-demo-${user.id}`;
    return mobileJson({
      token,
      deviceId,
      account: {
        id: demoAccountId,
        userId: user.id,
        shopName: "عرض تجريبي · محل وبقالة",
        ownerName: user.name,
        phone: user.phone ?? null,
        username: user.username,
        role: canAdmin ? "ADMIN" : "WAITER",
        isMarketer: true,
        marketerCanAdmin: canAdmin,
        marketerCanStaff: canStaff,
        businessType: "SHOP",
        currency: "ILS",
        isTrial: false,
        trialExpiresAt: null,
        subscriptionPlan: "PRO",
        subscriptionEndDate: null,
        isActive: true,
        createdAt: user.createdAt.toISOString(),
      },
      snapshot: {
        lastInvoiceNumber: 0,
        categories: [],
        products: [],
        tables: [],
        debtors: [],
        debtEntries: [],
        chargingTickets: [],
        invoices: [],
        expenses: [],
        purchases: [],
      },
    });
  }

  const subPlan = user.branch.subscriptionPlan || (user.branch.isTrial ? "TRIAL" : "PRO");
  const subEnd = user.branch.subscriptionEndDate ?? (user.branch.isTrial ? user.branch.trialExpiresAt : null);
  const subEndIso = subEnd ? subEnd.toISOString() : null;
  const subSig = signSubscriptionPayload(user.branchId, subPlan, subEndIso, user.branch.isActive);

  const snapshot = await loadBranchSnapshot(user.branchId, user);

  return mobileJson({
    token,
    deviceId,
    account: {
      id: user.branchId,
      userId: user.id,
      shopName: user.branch.name,
      ownerName: user.name,
      phone: user.phone ?? null,
      username: user.username,
      role: user.role,
      businessType: user.branch.businessType,
      currency: user.branch.currency,
      isTrial: user.branch.isTrial,
      trialExpiresAt: user.branch.trialExpiresAt ? user.branch.trialExpiresAt.toISOString() : null,
      subscriptionPlan: subPlan,
      subscriptionEndDate: subEndIso,
      isActive: user.branch.isActive,
      subscriptionSig: subSig,
      createdAt: user.createdAt.toISOString(),
    },
    snapshot,
  });
}
