import crypto from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getPaymentProvider } from "@/lib/payment-providers";
import { recordDebtCharge } from "@/lib/debt";
import { saveDebtorDetails } from "@/lib/debtor-insights";
import { authenticateMobileBearer, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { computeSubscriptionStatus } from "@/lib/subscription";

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** What a seller's app may change. Everything else belongs to the manager. */
const SELLER_KINDS = new Set(["SALE", "TABLE_CREATE", "CHARGING_START"]);

const saleSchema = z.object({
  clientUuid: z.string().uuid(),
  method: z.enum(["CASH", "DIGITAL", "DEBT"]),
  provider: z.enum(["BANK_OF_PALESTINE", "PALPAY", "JAWWAL_PAY"]).optional(),
  debtorId: z.string().optional(),
  debtorName: z.string().trim().max(60).optional(),
  label: z.string().trim().max(60).optional(),
  items: z.array(
    z.object({
      productId: z.string().nullable().optional(),
      name: z.string().trim().min(1).max(120),
      qty: z.number().positive().max(10_000),
      unitPriceCents: z.number().int().min(0).max(100_000_000),
      unitCostCents: z.number().int().min(0).max(100_000_000).optional().default(0),
    }),
  ).min(1),
});

export function OPTIONS() {
  return mobileOptions();
}

export async function POST(req: Request) {
  const user = await authenticateMobileBearer(req);
  if (user instanceof Response) return user;
  if (user.role === "FIELD_MARKETER") {
    return mobileJson({ error: "حساب العرض الوهمي يعمل محلياً فقط ولا يرسل بيانات للسيرفر" }, 403);
  }

  let body: { kind?: string; payload?: unknown };
  try {
    body = await req.json();
  } catch {
    return mobileJson({ error: "invalid json" }, 400);
  }

  const { kind, payload } = body;

  // Not a 403: older app versions sign the user out on 403 and drop the sales still waiting.
  // The change is refused here, and the next pull puts the app back in line with the server.
  if (user.role === "WAITER" && !SELLER_KINDS.has(kind ?? "")) {
    return mobileJson({ ok: false, skipped: true, error: "هذا التعديل للمدير فقط" });
  }

  try {
    if (kind === "SALE") {
      const sub = computeSubscriptionStatus({
        isActive: user.isActive,
        isTrial: user.isTrial,
        trialExpiresAt: user.trialExpiresAt,
        subscriptionPlan: user.subscriptionPlan,
        subscriptionEndDate: user.subscriptionEndDate,
      });
      if (!sub.canCreateInvoices) {
        // 402, not 403: the app keeps the sale queued and the user signed in (read-only, not locked out).
        return mobileJson({ error: "الحساب في وضع القراءة فقط. يرجى تجديد الاشتراك لإصدار فواتير جديدة.", code: "READ_ONLY" }, 402);
      }
      const parsed = saleSchema.safeParse(payload);
      if (!parsed.success) return mobileJson({ error: "بيانات الفاتورة غير صالحة" }, 400);
      const data = parsed.data;
      const existing = await db.invoice.findUnique({ where: { clientUuid: data.clientUuid } });
      if (existing && existing.branchId === user.branchId) return mobileJson({ ok: true, invoiceId: existing.id });

      if (user.role === "WAITER") {
        // A seller's app has no costs, so take them from the products to keep the manager's profit right
        const ids = data.items.flatMap((it) => (it.productId ? [it.productId] : []));
        const products = await db.product.findMany({
          where: { branchId: user.branchId, id: { in: ids } },
          select: { id: true, costCents: true, stripsPerBox: true },
        });
        const byId = new Map(products.map((p) => [p.id, p]));
        for (const it of data.items) {
          const p = it.productId ? byId.get(it.productId) : undefined;
          const isStrip = p && p.stripsPerBox > 1 && it.name.endsWith("(شريط)");
          it.unitCostCents = !p ? 0 : isStrip ? Math.round(p.costCents / p.stripsPerBox) : p.costCents;
        }
      }

      const subtotal = data.items.reduce((s, it) => s + Math.round(it.qty * it.unitPriceCents), 0);
      const cogs = data.items.reduce((s, it) => s + Math.round(it.qty * it.unitCostCents), 0);
      if (subtotal <= 0) return mobileJson({ error: "إجمالي الفاتورة صفر" }, 400);

      const inv = await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Branch" WHERE id = ${user.branchId} FOR UPDATE`;
        const last = await tx.invoice.aggregate({ where: { branchId: user.branchId }, _max: { number: true } });
        const number = (last._max.number ?? 0) + 1;

        const order = await tx.order.create({
          data: {
            branchId: user.branchId,
            tableId: null,
            waiterId: user.id,
            status: "PAID",
            items: {
              create: data.items.map((it) => ({
                productId: null,
                productName: it.name,
                qty: it.qty,
                unitPriceCents: it.unitPriceCents,
              })),
            },
          },
        });

        const createdInv = await tx.invoice.create({
          data: {
            branchId: user.branchId,
            number,
            clientUuid: data.clientUuid,
            orderId: order.id,
            tableName: data.method === "DEBT" ? (data.debtorName ? `دين - ${data.debtorName}` : "دين") : (data.label || "بيع مباشر"),
            subtotalCents: subtotal,
            taxCents: 0,
            totalCents: subtotal,
            cogsCents: cogs,
            createdById: user.id,
            items: {
              create: data.items.map((it) => ({
                productId: null,
                productName: it.name,
                qty: it.qty,
                unitPriceCents: it.unitPriceCents,
                unitCostCents: it.unitCostCents,
              })),
            },
            payments: {
              create: {
                method: data.method,
                provider: data.method === "DIGITAL" ? (data.provider ?? null) : null,
                amountCents: subtotal,
              },
            },
          },
        });

        if (data.method === "DEBT" && (data.debtorId || data.debtorName)) {
          let debtor = data.debtorId
            ? await tx.debtor.findFirst({ where: { id: data.debtorId, branchId: user.branchId } })
            : null;
          if (!debtor && data.debtorName) {
            debtor =
              (await tx.debtor.findFirst({ where: { branchId: user.branchId, name: data.debtorName } })) ??
              (await tx.debtor.create({ data: { branchId: user.branchId, name: data.debtorName, balanceCents: 0 } }));
          }
          if (debtor) {
            await recordDebtCharge(tx, {
              branchId: user.branchId,
              debtorId: debtor.id,
              invoiceId: createdInv.id,
              amountCents: subtotal,
              note: data.items.map((i) => i.name).join("، ").slice(0, 120),
            });
          }
        }
        return createdInv;
      });
      return mobileJson({ ok: true, invoiceId: inv.id });
    }

    if (kind === "DEBTOR_CREATE") {
      const p = z.object({ name: z.string().trim().min(2).max(60), phone: z.string().trim().max(30).optional() }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات الزبون غير صالحة" }, 400);
      try {
        await db.debtor.create({
          data: { branchId: user.branchId, name: p.data.name, phone: p.data.phone || null, balanceCents: 0 },
        });
      } catch (e) {
        if (!isUnique(e)) throw e;
      }
      return mobileJson({ ok: true });
    }

    if (kind === "DEBTOR_UPDATE") {
      const p = z.object({
        debtorName: z.string().trim().min(2).max(60),
        phone: z.string().trim().max(30).nullable(),
        creditLimitCents: z.number().int().positive().max(1_000_000_000).nullable(),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات الزبون غير صالحة" }, 400);
      const debtor = await db.debtor.findFirst({ where: { branchId: user.branchId, name: p.data.debtorName }, select: { id: true } });
      if (debtor) await saveDebtorDetails(user.branchId, debtor.id, { phone: p.data.phone || null, creditLimitCents: p.data.creditLimitCents });
      return mobileJson({ ok: true });
    }

    if (kind === "DEBT_PAY") {
      const p = z.object({
        clientUuid: z.string().uuid(),
        debtorName: z.string().trim().min(2).max(60),
        amountCents: z.number().int().positive(),
        method: z.enum(["CASH", "DIGITAL"]),
        provider: z.enum(["BANK_OF_PALESTINE", "PALPAY", "JAWWAL_PAY"]).optional(),
        note: z.string().trim().max(120).optional(),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات السداد غير صالحة" }, 400);
      const d = p.data;
      const existing = await db.invoice.findUnique({ where: { clientUuid: d.clientUuid } });
      if (existing && existing.branchId === user.branchId) return mobileJson({ ok: true });

      const provObj = d.method === "DIGITAL" ? getPaymentProvider(d.provider) : null;
      await db.$transaction(async (tx) => {
        const debtor =
          (await tx.debtor.findFirst({ where: { branchId: user.branchId, name: d.debtorName } })) ??
          (await tx.debtor.create({ data: { branchId: user.branchId, name: d.debtorName, balanceCents: 0 } }));
        const label = d.note || (provObj ? `سداد دين - ${provObj.label}` : "سداد دين نقدي");
        await tx.$queryRaw`SELECT id FROM "Branch" WHERE id = ${user.branchId} FOR UPDATE`;
        const agg = await tx.invoice.aggregate({ where: { branchId: user.branchId }, _max: { number: true } });
        const number = (agg._max.number ?? 0) + 1;
        const order = await tx.order.create({
          data: {
            branchId: user.branchId,
            tableId: null,
            waiterId: user.id,
            status: "PAID",
            items: { create: [{ productId: null, productName: label, qty: 1, unitPriceCents: d.amountCents }] },
          },
        });
        const inv = await tx.invoice.create({
          data: {
            branchId: user.branchId,
            number,
            clientUuid: d.clientUuid,
            orderId: order.id,
            tableName: `سداد - ${debtor.name}`,
            subtotalCents: d.amountCents,
            taxCents: 0,
            totalCents: d.amountCents,
            cogsCents: 0,
            createdById: user.id,
            items: { create: [{ productId: null, productName: label, qty: 1, unitPriceCents: d.amountCents, unitCostCents: 0 }] },
            payments: { create: [{ method: d.method, provider: provObj?.id ?? null, amountCents: d.amountCents }] },
          },
        });
        await tx.debtor.update({ where: { id: debtor.id }, data: { balanceCents: { increment: d.amountCents } } });
        await tx.debtEntry.create({
          data: { branchId: user.branchId, debtorId: debtor.id, invoiceId: inv.id, amountCents: d.amountCents, provider: provObj?.id ?? null, note: label },
        });
      });
      return mobileJson({ ok: true });
    }

    if (kind === "EXPENSE") {
      const p = z.object({
        clientUuid: z.string().uuid().optional(),
        title: z.string().trim().min(1).max(80),
        amountCents: z.number().int().positive(),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات المصروف غير صالحة" }, 400);
      try {
        await db.expense.create({
          data: {
            branchId: user.branchId,
            clientUuid: p.data.clientUuid ?? crypto.randomUUID(),
            title: p.data.title,
            amountCents: p.data.amountCents,
          },
        });
      } catch (e) {
        if (!isUnique(e)) throw e;
      }
      return mobileJson({ ok: true });
    }

    if (kind === "PURCHASE") {
      const p = z.object({
        clientUuid: z.string().uuid().optional(),
        supplier: z.string().trim().min(1).max(60),
        method: z.enum(["CASH", "DIGITAL", "DEBT"]),
        totalCents: z.number().int().positive(),
        paidCents: z.number().int().min(0),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات المشتريات غير صالحة" }, 400);
      try {
        const sup =
          (await db.supplier.findFirst({ where: { branchId: user.branchId, name: p.data.supplier } })) ??
          (await db.supplier.create({ data: { branchId: user.branchId, name: p.data.supplier } }));
        await db.purchase.create({
          data: {
            branchId: user.branchId,
            clientUuid: p.data.clientUuid ?? crypto.randomUUID(),
            supplierId: sup.id,
            method: p.data.method,
            totalCents: p.data.totalCents,
            paidCents: p.data.paidCents,
            createdById: user.id,
          },
        });
      } catch (e) {
        if (!isUnique(e)) throw e;
      }
      return mobileJson({ ok: true });
    }

    if (kind === "PURCHASE_UPDATE") {
      if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
        return mobileJson({ error: "التعديل على المشتريات ذات الدفعة الجزئية متاح لحساب المدير فقط" }, 403);
      }
      const p = z.object({
        id: z.string().min(1),
        supplier: z.string().trim().min(1).max(60),
        method: z.enum(["CASH", "DIGITAL", "DEBT"]),
        totalCents: z.number().int().positive(),
        paidCents: z.number().int().min(0),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات تعديل المشتريات غير صالحة" }, 400);
      if (p.data.paidCents > p.data.totalCents) {
        return mobileJson({ error: "المدفوع لا يمكن أن يتجاوز الإجمالي" }, 400);
      }
      const existing = await db.purchase.findFirst({ where: { id: p.data.id, branchId: user.branchId } });
      if (!existing) return mobileJson({ error: "فاتورة المشتريات غير موجودة" }, 404);
      if (existing.paidCents >= existing.totalCents) {
        return mobileJson({ error: "يمكن تعديل الفواتير ذات الدفعة الجزئية فقط" }, 400);
      }
      const sup =
        (await db.supplier.findFirst({ where: { branchId: user.branchId, name: p.data.supplier } })) ??
        (await db.supplier.create({ data: { branchId: user.branchId, name: p.data.supplier } }));
      await db.purchase.update({
        where: { id: existing.id },
        data: {
          supplierId: sup.id,
          method: p.data.method,
          totalCents: p.data.totalCents,
          paidCents: p.data.paidCents,
        },
      });
      await db.activityLog.create({
        data: {
          branchId: user.branchId,
          userId: user.id,
          action: "PURCHASE_UPDATED",
          entity: "Purchase",
          entityId: existing.id,
          details: { totalCents: p.data.totalCents, paidCents: p.data.paidCents, method: p.data.method },
        },
      });
      return mobileJson({ ok: true });
    }

    if (kind === "CATEGORY_CREATE") {
      const p = z.object({ id: z.string().optional(), name: z.string().trim().min(1).max(60) }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات القسم غير صالحة" }, 400);
      const existing = await db.category.findFirst({ where: { branchId: user.branchId, name: p.data.name } });
      if (!existing) {
        await db.category.create({
          data: { branchId: user.branchId, name: p.data.name, sortOrder: 0 },
        });
      } else if (existing.deleted) {
        await db.category.update({
          where: { id: existing.id },
          data: { deleted: false },
        });
      }
      return mobileJson({ ok: true });
    }

    if (kind === "CATEGORY_UPDATE") {
      const p = z.object({
        previousName: z.string().trim().min(1).max(60),
        name: z.string().trim().min(1).max(60),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات القسم غير صالحة" }, 400);
      const existing = await db.category.findFirst({
        where: { branchId: user.branchId, name: p.data.previousName, deleted: false },
      });
      if (existing) {
        await db.category.update({
          where: { id: existing.id },
          data: { name: p.data.name },
        });
      } else {
        const byNew = await db.category.findFirst({ where: { branchId: user.branchId, name: p.data.name } });
        if (!byNew) {
          await db.category.create({ data: { branchId: user.branchId, name: p.data.name, sortOrder: 0 } });
        } else if (byNew.deleted) {
          await db.category.update({ where: { id: byNew.id }, data: { deleted: false } });
        }
      }
      return mobileJson({ ok: true });
    }

    if (kind === "CATEGORY_DELETE") {
      const p = z.object({ name: z.string().trim().min(1).max(60) }).safeParse(payload);
      if (!p.success) return mobileJson({ ok: true });
      await db.category.updateMany({
        where: { branchId: user.branchId, name: p.data.name, deleted: false },
        data: { deleted: true },
      });
      return mobileJson({ ok: true });
    }

    if (kind === "PRODUCT_CREATE") {
      const p = z.object({
        name: z.string().trim().min(1).max(120),
        categoryName: z.string().trim().max(60).optional(),
        unit: z.string().trim().max(30).default("حبة"),
        priceCents: z.number().int().min(0),
        costCents: z.number().int().min(0).default(0),
        stockQty: z.number().min(0).default(0),
        tracksStock: z.boolean().default(false),
        barcode: z.string().trim().max(60).optional(),
        activeIngredient: z.string().trim().max(120).optional(),
        stripsPerBox: z.number().int().min(1).default(1),
        stripPriceCents: z.number().int().min(0).optional(),
        imageUrl: z.string().max(500_000).optional(),
        available: z.boolean().default(true),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات الصنف غير صالحة" }, 400);
      const d = p.data;
      let cat = d.categoryName
        ? await db.category.findFirst({ where: { branchId: user.branchId, name: d.categoryName } })
        : null;
      if (!cat) {
        cat =
          (await db.category.findFirst({ where: { branchId: user.branchId } })) ??
          (await db.category.create({ data: { branchId: user.branchId, name: d.categoryName || "عام", sortOrder: 0 } }));
      }
      const exists = await db.product.findFirst({
        where: { branchId: user.branchId, name: d.name, deleted: false },
      });
      if (!exists) {
        await db.product.create({
          data: {
            branchId: user.branchId,
            categoryId: cat.id,
            name: d.name,
            unit: d.unit,
            priceCents: d.priceCents,
            costCents: d.costCents,
            stockQty: d.stockQty,
            tracksStock: d.tracksStock,
            barcode: d.barcode || null,
            activeIngredient: d.activeIngredient || null,
            stripsPerBox: d.stripsPerBox,
            stripPriceCents: d.stripPriceCents ?? null,
            imageUrl: d.imageUrl || null,
            available: d.available,
          },
        });
      }
      return mobileJson({ ok: true });
    }

    if (kind === "PRODUCT_UPDATE") {
      const p = z.object({
        previousName: z.string().trim().min(1).max(120).optional(),
        name: z.string().trim().min(1).max(120),
        categoryName: z.string().trim().max(60).optional(),
        unit: z.string().trim().max(30).default("حبة"),
        priceCents: z.number().int().min(0),
        costCents: z.number().int().min(0).default(0),
        barcode: z.string().trim().max(60).optional().nullable(),
        stripsPerBox: z.number().int().min(1).default(1),
        available: z.boolean().default(true),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات الصنف غير صالحة" }, 400);
      const d = p.data;
      let cat = d.categoryName
        ? await db.category.findFirst({ where: { branchId: user.branchId, name: d.categoryName } })
        : null;
      if (!cat) {
        cat =
          (await db.category.findFirst({ where: { branchId: user.branchId } })) ??
          (await db.category.create({ data: { branchId: user.branchId, name: d.categoryName || "عام", sortOrder: 0 } }));
      }
      const lookupName = d.previousName || d.name;
      const existing = await db.product.findFirst({
        where: { branchId: user.branchId, name: lookupName, deleted: false },
      });
      if (existing) {
        await db.product.update({
          where: { id: existing.id },
          data: {
            categoryId: cat.id,
            name: d.name,
            unit: d.unit,
            priceCents: d.priceCents,
            costCents: d.costCents,
            barcode: d.barcode ? d.barcode : null,
            stripsPerBox: d.stripsPerBox,
            available: d.available,
          },
        });
      } else {
        await db.product.create({
          data: {
            branchId: user.branchId,
            categoryId: cat.id,
            name: d.name,
            unit: d.unit,
            priceCents: d.priceCents,
            costCents: d.costCents,
            stockQty: 0,
            tracksStock: false,
            barcode: d.barcode ? d.barcode : null,
            stripsPerBox: d.stripsPerBox,
            available: d.available,
          },
        });
      }
      return mobileJson({ ok: true });
    }

    if (kind === "PRODUCT_DELETE") {
      const p = z.object({ name: z.string().trim().min(1).max(120) }).safeParse(payload);
      if (!p.success) return mobileJson({ ok: true });
      await db.product.updateMany({
        where: { branchId: user.branchId, name: p.data.name, deleted: false },
        data: { deleted: true },
      });
      return mobileJson({ ok: true });
    }

    if (kind === "TABLE_CREATE") {
      const p = z.object({ name: z.string().trim().min(1).max(40) }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "اسم الطاولة غير صالح" }, 400);
      const exists = await db.diningTable.findFirst({ where: { branchId: user.branchId, name: p.data.name, deleted: false } });
      if (!exists) {
        await db.diningTable.create({ data: { branchId: user.branchId, name: p.data.name } });
      }
      return mobileJson({ ok: true });
    }

    if (kind === "TABLE_DELETE") {
      const p = z.object({ name: z.string().trim().min(1).max(40) }).safeParse(payload);
      if (!p.success) return mobileJson({ ok: true });
      await db.diningTable.updateMany({
        where: { branchId: user.branchId, name: p.data.name, deleted: false },
        data: { deleted: true },
      });
      return mobileJson({ ok: true });
    }

    if (kind === "CHARGING_START") {
      const p = z.object({
        clientUuid: z.string().uuid().optional(),
        customerNote: z.string().trim().max(120).optional(),
        totalCents: z.number().int().min(0),
        items: z.array(z.object({ name: z.string(), qty: z.number(), unitPriceCents: z.number() })),
      }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "بيانات الشحن غير صالحة" }, 400);
      try {
        await db.chargingTicket.create({
          data: {
            branchId: user.branchId,
            clientUuid: p.data.clientUuid ?? crypto.randomUUID(),
            customerNote: p.data.customerNote || null,
            totalCents: p.data.totalCents,
            items: p.data.items,
            status: "CHARGING",
          },
        });
      } catch (e) {
        if (!isUnique(e)) throw e;
      }
      return mobileJson({ ok: true });
    }

    if (kind === "CURRENCY_CHANGE") {
      const p = z.object({ currency: z.enum(["ILS", "EUR"]) }).safeParse(payload);
      if (!p.success) return mobileJson({ error: "العملة غير صالحة" }, 400);
      await db.branch.update({
        where: { id: user.branchId },
        data: { currency: p.data.currency },
      });
      return mobileJson({ ok: true });
    }

    return mobileJson({ ok: true });
  } catch (err) {
    console.error("mobile sync error", err);
    return mobileJson({ error: "تعذّرت المزامنة" }, 500);
  }
}
