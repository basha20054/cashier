"use server";
import { randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getBusinessConfig } from "@/lib/business";
import { DUMMY_HASH } from "@/lib/password";
import { createSession, getOrCreateDeviceId } from "@/lib/session";
import { hashDeviceClaim, TRIAL_DURATION_MS } from "@/lib/trial";

const schema = z.object({
  businessType: z.enum(["RESTAURANT", "SHOP", "PRODUCE", "PHARMACY", "DEBT_BOOK", "CHARGING_POINT"]),
  shopName: z.string().trim().max(60).optional(),
});

export type TrialState = { error?: string } | undefined;

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function startFreeTrial(_prev: TrialState, fd: FormData): Promise<TrialState> {
  const parsed = schema.safeParse({
    businessType: fd.get("businessType"),
    shopName: fd.get("shopName"),
  });
  if (!parsed.success) {
    return { error: "اختر نوع الخدمة المطلوبة للمتابعة" };
  }

  const { businessType, shopName } = parsed.data;
  const biz = getBusinessConfig(businessType);
  const branchName = shopName?.trim() || `تجربة · ${biz.shortLabel}`;
  const deviceId = await getOrCreateDeviceId();
  const claimKey = hashDeviceClaim(deviceId);
  const expiresAt = new Date(Date.now() + TRIAL_DURATION_MS);

  let userId = "";
  try {
    userId = await db.$transaction(async (tx) => {
      const existing = await tx.trialClaim.findUnique({ where: { ipHash: claimKey } });
      if (existing) {
        throw new Error("TRIAL_ALREADY_USED");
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
        data: {
          ipHash: claimKey,
          branchId: branch.id,
          expiresAt,
        },
      });

      await tx.activityLog.create({
        data: {
          branchId: branch.id,
          userId: user.id,
          action: "TRIAL_STARTED",
          entity: "Branch",
          entityId: branch.id,
          details: { businessType, expiresAt: expiresAt.toISOString() },
        },
      });

      return user.id;
    });
  } catch (e) {
    if ((e instanceof Error && e.message === "TRIAL_ALREADY_USED") || isUnique(e)) {
      return {
        error: "تم استخدام الشهر المجاني (30 يوماً) مسبقاً على هذا الجهاز، ولا يمكن فتح حساب تجريبي جديد.",
      };
    }
    throw e;
  }

  await createSession(userId, deviceId);
  redirect("/");
}
