import { z } from "zod";
import { db } from "@/lib/db";
import { authenticateMobileBearer, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { SUBSCRIPTION_PLANS } from "@/lib/subscription";

const schema = z.object({
  plan: z.enum(["BASIC", "PRO"]),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]),
  paymentMethod: z.enum(["PALPAY", "JAWWAL_PAY", "BANK_TRANSFER", "IBURAQ"]),
  receiptImageUrl: z.string().min(20).max(2_500_000),
  note: z.string().trim().max(200).optional(),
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
    return mobileJson({ error: "أكمل بيانات التحويل وأرفق صورة الإيصال" }, 400);
  }

  const { plan, billingCycle, paymentMethod, receiptImageUrl, note } = parsed.data;
  const planCfg = SUBSCRIPTION_PLANS[plan];
  const amountCents = billingCycle === "YEARLY" ? planCfg.yearlyCents : planCfg.monthlyCents;

  const created = await db.subscriptionPaymentRequest.create({
    data: {
      branchId: auth.branchId,
      plan,
      billingCycle,
      paymentMethod,
      amountCents,
      receiptImageUrl,
      note: note || null,
      status: "PENDING",
    },
  });

  return mobileJson({ ok: true, requestId: created.id });
}
