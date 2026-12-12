"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { recordDebtCharge } from "@/lib/debt";
import { getBusinessConfig } from "@/lib/business";

class UserError extends Error {}
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const lineSchema = z.object({
  productId: z.string().uuid().nullable(),
  name: z.string().trim().min(1).max(80),
  qty: z.number().positive().max(10_000),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
});

const quickSaleSchema = z.object({
  clientUuid: z.string().uuid(),
  method: z.enum(["CASH", "DIGITAL", "DEBT"]),
  debtorName: z.string().trim().max(60).optional(),
  label: z.string().trim().max(40).optional(),
  items: z.array(lineSchema).min(1).max(80),
});

export type QuickSaleInput = z.input<typeof quickSaleSchema>;

export async function createQuickSale(input: QuickSaleInput): Promise<{ invoiceId?: string; error?: string }> {
  await requirePermission("orders:write");
  const user = await requirePermission("payments:create");
  if (getBusinessConfig(user.businessType).hasTables) return { error: "هذه الواجهة غير مفعلة لحساب المطعم" };

  const parsed = quickSaleSchema.safeParse(input);
  if (!parsed.success) return { error: "تحقق من الأصناف والكميات قبل إتمام البيع" };
  const data = parsed.data;
  if (data.method === "DEBT" && !data.debtorName?.trim()) {
    return { error: "أدخل اسم صاحب الدين" };
  }

  for (const it of data.items) {
    if (Math.abs(it.qty * 1000 - Math.round(it.qty * 1000)) > 1e-6) {
      return { error: `الكمية للصنف «${it.name}» تقبل 3 خانات عشرية كحد أقصى` };
    }
  }

  const findDuplicate = async () => {
    const dup = await db.invoice.findUnique({ where: { clientUuid: data.clientUuid } });
    return dup && dup.branchId === user.branchId ? dup : null;
  };
  const already = await findDuplicate();
  if (already) return { invoiceId: already.id };

  // Merge duplicate catalog productIds so OrderItem @@unique([orderId, productId]) never collides.
  const mergedItems: typeof data.items = [];
  const byProduct = new Map<string, number>();
  for (const it of data.items) {
    if (it.productId) {
      const idx = byProduct.get(it.productId);
      if (idx !== undefined) {
        mergedItems[idx] = { ...mergedItems[idx], qty: Number((mergedItems[idx].qty + it.qty).toFixed(3)) };
        continue;
      }
      byProduct.set(it.productId, mergedItems.length);
    }
    mergedItems.push(it);
  }

  try {
    const invoice = await db.$transaction(
      async (tx) => {
        const resolved: {
          productId: string | null;
          productName: string;
          qty: number;
          unitPriceCents: number;
          unitCostCents: number;
          tracksStock: boolean;
        }[] = [];

        for (const it of mergedItems) {
          if (it.productId) {
            await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${it.productId} FOR UPDATE`;
            const product = await tx.product.findFirst({
              where: { id: it.productId, branchId: user.branchId, deleted: false, available: true },
            });
            if (!product) throw new UserError(`الصنف «${it.name}» غير متوفر`);
            if (product.tracksStock && it.qty > Number(product.stockQty)) {
              throw new UserError(`نفدت الكمية المتوفرة من «${product.name}»`);
            }
            resolved.push({
              productId: product.id,
              productName: product.name,
              qty: it.qty,
              unitPriceCents: product.priceCents,
              unitCostCents: product.costCents,
              tracksStock: product.tracksStock,
            });
          } else {
            if (it.unitPriceCents <= 0) throw new UserError(`أدخل سعراً صالحاً للصنف «${it.name}»`);
            resolved.push({
              productId: null,
              productName: it.name,
              qty: it.qty,
              unitPriceCents: it.unitPriceCents,
              unitCostCents: 0,
              tracksStock: false,
            });
          }
        }

        let subtotal = 0;
        let cogs = 0;
        for (const r of resolved) {
          subtotal += Math.round(r.qty * r.unitPriceCents);
          cogs += Math.round(r.qty * r.unitCostCents);
        }
        if (subtotal <= 0) throw new UserError("إجمالي الفاتورة يجب أن يكون أكبر من صفر");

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
              create: resolved.map((r) => ({
                productId: r.productId,
                productName: r.productName,
                qty: r.qty,
                unitPriceCents: r.unitPriceCents,
              })),
            },
          },
        });

        const inv = await tx.invoice.create({
          data: {
            branchId: user.branchId,
            number,
            clientUuid: data.clientUuid,
            orderId: order.id,
            tableName: data.method === "DEBT" ? (data.debtorName?.trim() || "دين") : (data.label?.trim() || "بيع مباشر"),
            subtotalCents: subtotal,
            taxCents: 0,
            totalCents: subtotal,
            cogsCents: cogs,
            createdById: user.id,
            items: {
              create: resolved.map((r) => ({
                productId: r.productId,
                productName: r.productName,
                qty: r.qty,
                unitPriceCents: r.unitPriceCents,
                unitCostCents: r.unitCostCents,
              })),
            },
            payments: { create: { method: data.method, amountCents: subtotal } },
          },
        });

        if (data.method === "DEBT") {
          await recordDebtCharge(tx, {
            branchId: user.branchId,
            debtorName: data.debtorName!,
            invoiceId: inv.id,
            amountCents: subtotal,
            note: data.label?.trim() || `فاتورة #${number}`,
          });
        }

        for (const r of resolved) {
          if (!r.productId || !r.tracksStock) continue;
          await tx.product.update({ where: { id: r.productId }, data: { stockQty: { decrement: r.qty } } });
          await tx.inventoryMovement.create({
            data: {
              branchId: user.branchId,
              productId: r.productId,
              type: "SALE",
              qty: -r.qty,
              unitCostCents: r.unitCostCents,
              refId: inv.id,
            },
          });
        }

        await tx.activityLog.create({
          data: {
            branchId: user.branchId,
            userId: user.id,
            action: "QUICK_SALE",
            entity: "Invoice",
            entityId: inv.id,
            details: { number, method: data.method, totalCents: subtotal },
          },
        });
        return inv;
      },
      { timeout: 15000, maxWait: 10000 },
    );

    revalidatePath("/");
    revalidatePath("/invoices");
    revalidatePath("/reports/debts");
    revalidatePath("/menu");
    revalidatePath("/purchases");
    return { invoiceId: invoice.id };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    if (isUnique(e)) {
      const dup = await findDuplicate();
      if (dup) return { invoiceId: dup.id };
    }
    throw e;
  }
}
