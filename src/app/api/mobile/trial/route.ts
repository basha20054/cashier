import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getBusinessConfig } from "@/lib/business";
import { DUMMY_HASH } from "@/lib/password";
import { getClientIpHash, hashDeviceClaim, TRIAL_DAYS, TRIAL_DURATION_MS } from "@/lib/trial";
import { loadBranchSnapshot, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { signSubscriptionPayload } from "@/lib/subscription";

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const MOBILE_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const schema = z.object({
  businessType: z.enum(["RESTAURANT", "SHOP", "PRODUCE", "PHARMACY", "DEBT_BOOK", "CHARGING_POINT"]),
  shopName: z.string().trim().max(60).optional(),
  deviceId: z.string().trim().min(6).max(80).optional(),
  /** The phone's own id from newer app versions: survives clearing data and reinstalling. */
  hardwareId: z.string().trim().min(6).max(80).optional(),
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
    return mobileJson({ error: "اختر نوع الخدمة المطلوبة للمتابعة" }, 400);
  }

  const { businessType, shopName } = parsed.data;
  const biz = getBusinessConfig(businessType);
  const branchName = shopName?.trim() || `تجربة · ${biz.shortLabel}`;
  const expiresAt = new Date(Date.now() + TRIAL_DURATION_MS);
  const deviceId = parsed.data.deviceId || `mob-${randomBytes(8).toString("hex")}`;
  // One free month per phone. Newer apps send the phone's own id; older ones only the id saved in the app.
  // A trial started before this change is still found by its old app id, so it is not lost.
  const hardwareKey = parsed.data.hardwareId ? hashDeviceClaim(parsed.data.hardwareId) : null;
  const legacyKey = parsed.data.deviceId ? hashDeviceClaim(parsed.data.deviceId) : null;
  const claimKey = hardwareKey ?? legacyKey ?? (await getClientIpHash());

  let result: {
    userId: string;
    branchId: string;
    branchName: string;
    businessType: "RESTAURANT" | "SHOP" | "PRODUCE" | "PHARMACY" | "DEBT_BOOK" | "CHARGING_POINT";
    currency: string;
    username: string;
    expiresAt: Date;
    createdAt: string;
  };
  try {
    result = await db.$transaction(async (tx) => {
      const existing =
        (await tx.trialClaim.findUnique({ where: { ipHash: claimKey } })) ??
        (legacyKey && legacyKey !== claimKey ? await tx.trialClaim.findUnique({ where: { ipHash: legacyKey } }) : null);
      if (existing) {
        if (existing.expiresAt.getTime() <= Date.now()) {
          throw new Error("TRIAL_EXPIRED");
        }
        const existingBranch = await tx.branch.findUnique({
          where: { id: existing.branchId },
          include: { users: { where: { deleted: false, active: true }, take: 1 } },
        });
        const existingUser = existingBranch?.users[0];
        if (!existingBranch || !existingUser) {
          throw new Error("TRIAL_ALREADY_USED");
        }
        return {
          userId: existingUser.id,
          branchId: existingBranch.id,
          branchName: existingBranch.name,
          businessType: existingBranch.businessType,
          currency: existingBranch.currency,
          username: existingUser.username,
          expiresAt: existingBranch.trialExpiresAt ?? existing.expiresAt,
          createdAt: existingUser.createdAt.toISOString(),
        };
      }

      const branch = await tx.branch.create({
        data: {
          name: branchName,
          currency: "ILS",
          businessType,
          isTrial: true,
          trialExpiresAt: expiresAt,
          subscriptionPlan: "TRIAL",
          subscriptionEndDate: expiresAt,
          isActive: true,
        },
      });

      const username = `trial_${randomBytes(6).toString("hex")}`;
      const user = await tx.user.create({
        data: {
          branchId: branch.id,
          name: "مستخدم تجريبي",
          username,
          passwordHash: DUMMY_HASH,
          role: "ADMIN",
          maxDevices: 1,
          grants: [],
        },
      });

      await tx.trialClaim.create({
        data: { ipHash: claimKey, branchId: branch.id, expiresAt },
      });

      await tx.activityLog.create({
        data: {
          branchId: branch.id,
          userId: user.id,
          action: "TRIAL_STARTED",
          entity: "Branch",
          entityId: branch.id,
          details: { businessType, expiresAt: expiresAt.toISOString(), source: "mobile" },
        },
      });

      return {
        userId: user.id,
        branchId: branch.id,
        branchName,
        businessType,
        currency: "ILS",
        username,
        expiresAt,
        createdAt: user.createdAt.toISOString(),
      };
    });
  } catch (e) {
    if (e instanceof Error && e.message === "TRIAL_EXPIRED") {
      return mobileJson(
        { error: `انتهت مدة الشهر المجاني (${TRIAL_DAYS} يوماً) لهذا الجهاز. تواصل معنا لتفعيل اشتراك دائم.` },
        403,
      );
    }
    if ((e instanceof Error && e.message === "TRIAL_ALREADY_USED") || isUnique(e)) {
      return mobileJson(
        { error: `تم استخدام الشهر المجاني (${TRIAL_DAYS} يوماً) مسبقاً على هذا الجهاز، ولا يمكن فتح حساب تجريبي جديد.` },
        403,
      );
    }
    throw e;
  }

  const token = randomBytes(32).toString("base64url");
  await db.session.deleteMany({ where: { userId: result.userId } });
  await db.session.create({
    data: {
      userId: result.userId,
      tokenHash: hashToken(token),
      deviceId,
      expiresAt: new Date(Date.now() + MOBILE_SESSION_TTL_MS),
    },
  });

  const snapshot = await loadBranchSnapshot(result.branchId, { id: result.userId, role: "ADMIN" });

  return mobileJson({
    token,
    deviceId,
    account: {
      id: result.branchId,
      userId: result.userId,
      shopName: result.branchName,
      ownerName: "مستخدم تجريبي",
      phone: null,
      username: result.username,
      role: "ADMIN",
      businessType: result.businessType,
      currency: result.currency,
      isTrial: true,
      trialExpiresAt: result.expiresAt.toISOString(),
      subscriptionPlan: "TRIAL",
      subscriptionEndDate: result.expiresAt.toISOString(),
      isActive: true,
      subscriptionSig: signSubscriptionPayload(result.branchId, "TRIAL", result.expiresAt.toISOString(), true),
      createdAt: result.createdAt,
    },
    snapshot,
  });
}
