import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import type { Role } from "@/lib/permissions";
import type { BusinessType } from "@/lib/business";
import { creditLeft } from "@/lib/debtor";
import { loadCreditLimits, loadOwingSince } from "@/lib/debtor-insights";
import { signSubscriptionPayload, type SubscriptionPlan } from "@/lib/subscription";

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export const MOBILE_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export function mobileJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: MOBILE_CORS_HEADERS });
}

export function mobileOptions() {
  return new Response(null, { status: 204, headers: MOBILE_CORS_HEADERS });
}

export type MobileAuthUser = {
  id: string;
  name: string;
  phone: string | null;
  username: string;
  role: Role;
  grants: string[];
  branchId: string;
  branchName: string;
  businessType: BusinessType;
  currency: string;
  isTrial: boolean;
  trialExpiresAt: string | null;
  subscriptionPlan: SubscriptionPlan;
  subscriptionEndDate: string | null;
  isActive: boolean;
  subscriptionSig: string;
  createdAt: string;
};

export async function authenticateMobileBearer(req: Request): Promise<MobileAuthUser | Response> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return mobileJson({ error: "يرجى تسجيل الدخول", code: "UNAUTHENTICATED" }, 401);
  }

  const s = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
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
      },
    },
  });

  const now = new Date();
  if (!s || s.expiresAt < now || !s.user.active || s.user.deleted) {
    return mobileJson({ error: "الحساب موقوف أو انتهت الجلسة", code: "ACCOUNT_DISABLED" }, 401);
  }

  // A suspended shop is signed out of the app, the same as on the website.
  if (s.user.role !== "FIELD_MARKETER" && s.user.role !== "SUPER_ADMIN" && !s.user.branch.isActive) {
    return mobileJson({ error: "هذا الحساب موقوف. تواصل مع الإدارة لإعادة تفعيله.", code: "ACCOUNT_SUSPENDED" }, 401);
  }

  const subPlan = (s.user.branch.subscriptionPlan || (s.user.branch.isTrial ? "TRIAL" : "PRO")) as SubscriptionPlan;
  const subEnd = s.user.branch.subscriptionEndDate ?? (s.user.branch.isTrial ? s.user.branch.trialExpiresAt : null);
  const subEndIso = subEnd ? subEnd.toISOString() : null;
  const isActive = s.user.branch.isActive;

  return {
    id: s.user.id,
    name: s.user.name,
    phone: s.user.phone ?? null,
    username: s.user.username,
    role: s.user.role,
    grants: s.user.grants ?? [],
    branchId: s.user.branchId,
    branchName: s.user.branch.name,
    businessType: s.user.branch.businessType,
    currency: s.user.branch.currency,
    isTrial: s.user.branch.isTrial,
    trialExpiresAt: s.user.branch.trialExpiresAt ? s.user.branch.trialExpiresAt.toISOString() : null,
    subscriptionPlan: subPlan,
    subscriptionEndDate: subEndIso,
    isActive,
    subscriptionSig: signSubscriptionPayload(s.user.branchId, subPlan, subEndIso, isActive),
    createdAt: s.user.createdAt.toISOString(),
  };
}

/**
 * What one person's app may hold. A seller gets their own invoices and no costs, balances,
 * expenses or purchases: data hidden only by the screen could still be read on the device.
 */
export async function loadBranchSnapshot(branchId: string, viewer: { id: string; role: Role }) {
  const seller = viewer.role === "WAITER";
  const since90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const [categories, products, tables, debtors, debtEntries, chargingTickets, invoices, expenses, purchases, lastInvoice, limits, owing] =
    await Promise.all([
      db.category.findMany({ where: { branchId, deleted: false }, orderBy: { sortOrder: "asc" } }),
      db.product.findMany({ where: { branchId, deleted: false } }),
      db.diningTable.findMany({
        where: { branchId, deleted: false },
        include: {
          orders: {
            where: { status: "OPEN" },
            include: { items: { include: { product: { select: { name: true } } } } },
          },
        },
      }),
      db.debtor.findMany({ where: { branchId }, orderBy: { updatedAt: "desc" } }),
      seller ? [] : db.debtEntry.findMany({
        // Everything for customers who still owe, so their statement is complete
        where: { branchId, OR: [{ createdAt: { gte: since90 } }, { debtor: { balanceCents: { lt: 0 } } }] },
        orderBy: { createdAt: "desc" },
        take: 2000,
      }),
      db.chargingTicket.findMany({ where: { branchId, status: "CHARGING" }, orderBy: { createdAt: "desc" } }),
      db.invoice.findMany({
        where: { branchId, createdAt: { gte: since90 }, ...(seller ? { createdById: viewer.id } : {}) },
        orderBy: { number: "desc" },
        // The manager's phone builds its reports from these, with every seller's sales, so a busy
        // shop needs more than a few days of them. A seller only gets their own.
        take: seller ? 300 : 3000,
        include: { items: true, payments: { take: 1, select: { method: true, provider: true } } },
      }),
      seller ? [] : db.expense.findMany({ where: { branchId, spentAt: { gte: since90 } }, orderBy: { spentAt: "desc" }, take: 200 }),
      seller ? [] : db.purchase.findMany({
        where: { branchId, purchasedAt: { gte: since90 } },
        orderBy: { purchasedAt: "desc" },
        take: 200,
        include: { supplier: { select: { name: true } } },
      }),
      db.invoice.aggregate({ where: { branchId }, _max: { number: true } }),
      loadCreditLimits(branchId),
      seller ? new Map<string, string>() : loadOwingSince(branchId),
    ]);

  return {
    lastInvoiceNumber: lastInvoice._max.number ?? 0,
    categories: categories.map((c) => ({ id: c.id, accountId: branchId, name: c.name })),
    products: products.map((p) => ({
      id: p.id,
      accountId: branchId,
      categoryId: p.categoryId,
      name: p.name,
      unit: p.unit,
      priceCents: p.priceCents,
      costCents: seller ? 0 : p.costCents,
      stockQty: Number(p.stockQty),
      tracksStock: p.tracksStock,
      barcode: p.barcode ?? undefined,
      activeIngredient: p.activeIngredient ?? undefined,
      stripsPerBox: p.stripsPerBox,
      stripPriceCents: p.stripPriceCents ?? undefined,
      imageUrl: p.imageUrl ?? undefined,
      available: p.available,
    })),
    tables: tables.map((t) => {
      const openOrder = t.orders[0];
      return {
        id: t.id,
        accountId: branchId,
        name: t.name,
        status: t.status,
        items: openOrder
          ? openOrder.items.map((it) => ({
              productId: it.productId ?? "",
              name: it.product?.name ?? it.productName ?? "صنف",
              qty: Number(it.qty),
              unitPriceCents: it.unitPriceCents,
            }))
          : [],
      };
    }),
    debtors: debtors.map((d) => ({
      id: d.id,
      accountId: branchId,
      name: d.name,
      phone: seller ? undefined : (d.phone ?? undefined),
      balanceCents: seller ? 0 : d.balanceCents,
      // A seller gets only what is left of the limit, which is enough for the warning
      creditLimitCents: (seller ? creditLeft(limits.get(d.id), d.balanceCents) : limits.get(d.id)) ?? undefined,
      owingSince: owing.get(d.id),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    })),
    debtEntries: debtEntries.map((e) => ({
      id: e.id,
      accountId: branchId,
      debtorId: e.debtorId,
      invoiceId: e.invoiceId ?? undefined,
      amountCents: e.amountCents,
      provider: e.provider ?? undefined,
      note: e.note ?? undefined,
      createdAt: e.createdAt.toISOString(),
    })),
    chargingTickets: chargingTickets.map((ct) => ({
      id: ct.id,
      accountId: branchId,
      customerNote: ct.customerNote ?? undefined,
      items: Array.isArray(ct.items) ? ct.items : [],
      totalCents: ct.totalCents,
      createdAt: ct.createdAt.toISOString(),
    })),
    invoices: invoices.map((i) => ({
      id: i.id,
      accountId: branchId,
      number: i.number,
      tableName: i.tableName,
      totalCents: i.totalCents,
      cogsCents: seller ? 0 : i.cogsCents,
      method: i.payments[0]?.method ?? "CASH",
      provider: i.payments[0]?.provider ?? undefined,
      status: i.status,
      items: i.items.map((it) => ({
        productId: it.productId,
        name: it.productName,
        qty: Number(it.qty),
        unitPriceCents: it.unitPriceCents,
        unitCostCents: seller ? 0 : it.unitCostCents,
      })),
      createdAt: i.createdAt.toISOString(),
    })),
    expenses: expenses.map((ex) => ({
      id: ex.id,
      accountId: branchId,
      title: ex.title,
      amountCents: ex.amountCents,
      spentAt: ex.spentAt.toISOString(),
    })),
    purchases: purchases.map((p) => ({
      id: p.id,
      accountId: branchId,
      supplier: p.supplier?.name ?? "مورد",
      method: p.method,
      totalCents: p.totalCents,
      paidCents: p.paidCents,
      note: p.notes ?? undefined,
      purchasedAt: p.purchasedAt.toISOString(),
    })),
  };
}
