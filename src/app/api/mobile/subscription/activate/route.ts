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

  const codeStr = parsed.data.code.toUpperCase();
  const now = new Date();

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

      await tx.activationCode.update({
        where: { id: codeRow.id },
        data: { usedByBranchId: auth.branchId, usedAt: now },
      });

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
    if (e instanceof Error && e.message === "NOT_FOUND") {
      return mobileJson({ error: "كود التفعيل غير موجود. تأكد من كتابته بشكل صحيح." }, 404);
    }
    if (e instanceof Error && e.message === "ALREADY_USED") {
      return mobileJson({ error: "هذا الكود تم استخدامه مسبقاً." }, 400);
    }
    return mobileJson({ error: "تعذر تفعيل الكود. حاول مرة أخرى." }, 500);
  }
}
