import { z } from "zod";
import { db } from "@/lib/db";
import { authenticateMobileBearer, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { signSubscriptionPayload } from "@/lib/subscription";

const schema = z.object({
  code: z.string().trim().min(4).max(40),
});

export function OPTIONS() {
  return mobileOptions();
}

export async function POST(req: Request) {
  const auth = await authenticateMobileBearer(req);
  if (auth instanceof Response) return auth;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return mobileJson({ error: "طلب غير صالح" }, 400);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return mobileJson({ error: "أدخل كود التفعيل الصحيح" }, 400);
  }

  if (auth.role === "FIELD_MARKETER") {
    return mobileJson({ error: "لا يمكن تفعيل اشتراك على حساب العرض التجريبي" }, 403);
  }

  const codeStr = parsed.data.code.toUpperCase();
  const now = new Date();

  // Guessing guard: 5 wrong codes per shop in 15 minutes.
  const failures = await db.activityLog.count({
    where: {
      action: "ACTIVATION_FAILED",
      branchId: auth.branchId,
      createdAt: { gte: new Date(now.getTime() - 15 * 60 * 1000) },
    },
  });
  if (failures >= 5) {
    return mobileJson({ error: "محاولات كثيرة لإدخال كود غير صحيح. حاول بعد 15 دقيقة." }, 429);
  }

  try {
    const updated = await db.$transaction(async (tx) => {
      const codeRow = await tx.activationCode.findUnique({ where: { code: codeStr } });
      if (!codeRow) {
        throw new Error("NOT_FOUND");
      }
      if (codeRow.usedAt) {
        throw new Error("ALREADY_USED");
      }

      const branch = await tx.branch.findUnique({
        where: { id: auth.branchId },
        select: { subscriptionEndDate: true, trialExpiresAt: true },
      });
      const currentEnd = branch?.subscriptionEndDate ?? branch?.trialExpiresAt ?? now;
      const baseMs = Math.max(now.getTime(), currentEnd.getTime());
      const newEndDate = new Date(baseMs + codeRow.durationDays * 86_400_000);

      // Claim the code only if it is still unused, so two requests at once cannot both use it.
      const claimed = await tx.activationCode.updateMany({
        where: { id: codeRow.id, usedAt: null },
        data: { usedByBranchId: auth.branchId, usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new Error("ALREADY_USED");
      }

      const updatedBranch = await tx.branch.update({
        where: { id: auth.branchId },
        data: {
          isTrial: false,
          subscriptionPlan: codeRow.plan,
          subscriptionEndDate: newEndDate,
          isActive: true,
        },
      });

      await tx.user.updateMany({
        where: { branchId: auth.branchId, deleted: false },
        data: { maxDevices: codeRow.maxDevices, active: true },
      });

      await tx.activityLog.create({
        data: {
          branchId: auth.branchId,
          userId: auth.id,
          action: "SUBSCRIPTION_CODE_ACTIVATED",
          entity: "ActivationCode",
          entityId: codeRow.id,
          details: { code: codeStr, plan: codeRow.plan, durationDays: codeRow.durationDays },
        },
      });

      return updatedBranch;
    });

    const endIso = updated.subscriptionEndDate ? updated.subscriptionEndDate.toISOString() : null;
    return mobileJson({
      ok: true,
      account: {
        id: auth.branchId,
        userId: auth.id,
        shopName: auth.branchName,
        ownerName: auth.name,
        username: auth.username,
        businessType: auth.businessType,
        currency: auth.currency,
        isTrial: false,
        trialExpiresAt: null,
        subscriptionPlan: updated.subscriptionPlan,
        subscriptionEndDate: endIso,
        isActive: updated.isActive,
        subscriptionSig: signSubscriptionPayload(auth.branchId, updated.subscriptionPlan, endIso, updated.isActive),
      },
    });
  } catch (e) {
    if (e instanceof Error && (e.message === "NOT_FOUND" || e.message === "ALREADY_USED")) {
      await db.activityLog
        .create({
          data: {
            branchId: auth.branchId,
            userId: auth.id,
            action: "ACTIVATION_FAILED",
            entity: "ActivationCode",
            entityId: codeStr.slice(0, 40),
          },
        })
        .catch(() => undefined);
    }
    if (e instanceof Error && e.message === "NOT_FOUND") {
      return mobileJson({ error: "كود التفعيل غير موجود. تأكد من كتابته بشكل صحيح." }, 404);
    }
    if (e instanceof Error && e.message === "ALREADY_USED") {
      return mobileJson({ error: "هذا الكود تم استخدامه مسبقاً." }, 400);
    }
    return mobileJson({ error: "تعذر تفعيل الكود. حاول مرة أخرى." }, 500);
  }
}
