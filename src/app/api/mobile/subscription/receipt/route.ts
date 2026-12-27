import { z } from "zod";
import { db } from "@/lib/db";
import { authenticateMobileBearer, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { SUBSCRIPTION_PLANS } from "@/lib/subscription";

const schema = z.object({
  plan: z.enum(["BASIC", "PRO"]),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]),
  paymentMethod: z.enum(["PALPAY", "JAWWAL_PAY", "BANK_TRANSFER", "IBURAQ"]),
  receiptImageUrl: z.string().min(20).max(3_500_000),
  shopName: z.string().trim().max(80).optional(),
  note: z.string().trim().max(400).optional(),
});

export function OPTIONS() {
  return mobileOptions();
}

const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = url.searchParams.get("ids") ?? "";
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => uuidRegex.test(s))
    .slice(0, 10);

  if (ids.length === 0) {
    return mobileJson({ statuses: [] });
  }

  try {
    const rows = await db.subscriptionPaymentRequest.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        status: true,
        plan: true,
        billingCycle: true,
        senderShopName: true,
        reviewedAt: true,
      },
    });
    return mobileJson({
      statuses: rows.map((r) => ({
        id: r.id,
        status: r.status,
        plan: r.plan,
        billingCycle: r.billingCycle,
        shopName: r.senderShopName ?? "",
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      })),
    });
  } catch (err) {
    console.error("receipt status check error", err);
    return mobileJson({ statuses: [] }, 500);
  }
}

export async function POST(req: Request) {
  let branchId: string | null = null;
  let defaultShopName: string | null = null;

  const hasAuthHeader = Boolean(req.headers.get("authorization"));
  if (hasAuthHeader) {
    const auth = await authenticateMobileBearer(req);
    if (!(auth instanceof Response)) {
      branchId = auth.branchId;
      defaultShopName = auth.branchName;
    }
  }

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

  const { plan, billingCycle, paymentMethod, receiptImageUrl, shopName, note } = parsed.data;
  const planCfg = SUBSCRIPTION_PLANS[plan];
  const amountCents = billingCycle === "YEARLY" ? planCfg.yearlyCents : planCfg.monthlyCents;

  try {
    const created = await db.subscriptionPaymentRequest.create({
      data: {
        branchId,
        senderShopName: shopName?.trim() || defaultShopName || "عميل جديد",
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
  } catch (err) {
    console.error("receipt upload error", err);
    return mobileJson({ error: "تعذر حفظ الإيصال على الخادم. حاول مرة أخرى." }, 500);
  }
}
