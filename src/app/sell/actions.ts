"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission, saleBlockedReason } from "@/lib/auth";
import { recordDebtCharge } from "@/lib/debt";

class UserError extends Error {}
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const lineSchema = z.object({
  productId: z.string().uuid().nullable(),
  name: z.string().trim().min(1).max(80),
  qty: z.number().positive().max(10_000),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
  saleMode: z.enum(["BOX", "STRIP"]).optional().default("BOX"),
});

const quickSaleSchema = z.object({
  clientUuid: z.string().uuid(),
  method: z.enum(["CASH", "DIGITAL", "DEBT"]),
  provider: z.enum(["BANK_OF_PALESTINE", "PALPAY", "JAWWAL_PAY"]).optional(),
  debtorId: z.string().min(1).max(80).optional(),
  debtorName: z.string().trim().min(2).max(60).optional(),
  label: z.string().trim().max(40).optional(),
  items: z.array(lineSchema).min(1).max(80),
});

export type QuickSaleInput = z.input<typeof quickSaleSchema>;

export async function createQuickSale(input: QuickSaleInput): Promise<{ invoiceId?: string; error?: string }> {
  await requirePermission("orders:write");
  const user = await requirePermission("payments:create");
  const blocked = saleBlockedReason(user);
  if (blocked) return { error: blocked };
  if (user.businessType === "RESTAURANT") return { error: "هذه الواجهة غير مفعلة لحساب المطعم" };

  const parsed = quickSaleSchema.safeParse(input);
  if (!parsed.success) return { error: "تحقق من الأصناف والكميات قبل إتمام البيع" };
  const data = parsed.data;
  if (data.method === "DEBT" && !data.debtorId && !data.debtorName) {
    return { error: "اختر اسم الزبون من دفتر الديون" };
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

  // Merge duplicate (productId + saleMode) lines cleanly
  const mergedItems: typeof data.items = [];
  const byKey = new Map<string, number>();
  for (const it of data.items) {
    if (it.productId) {
      const k = `${it.productId}:${it.saleMode}`;
      const idx = byKey.get(k);
      if (idx !== undefined) {
        mergedItems[idx] = { ...mergedItems[idx], qty: Number((mergedItems[idx].qty + it.qty).toFixed(3)) };
        continue;
      }
      byKey.set(k, mergedItems.length);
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
          stockDeduction: number;
          unitPriceCents: number;
          unitCostCents: number;
          tracksStock: boolean;
        }[] = [];

        // Lock unique productIds in sorted order to avoid deadlocks and check total stock across BOX+STRIP lines
        const uniqueProductIds = [...new Set(mergedItems.map((i) => i.productId).filter((x): x is string => Boolean(x)))].sort();
        const productsById = new Map<string, Awaited<ReturnType<typeof tx.product.findFirst>>>();
        for (const pid of uniqueProductIds) {
          await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${pid} FOR UPDATE`;
          const product = await tx.product.findFirst({
            where: { id: pid, branchId: user.branchId, deleted: false, available: true },
          });
          if (!product) throw new UserError("أحد الأصناف المختارة غير متوفر");
          productsById.set(pid, product);
        }

        const totalStockNeeded = new Map<string, number>();

        for (const it of mergedItems) {
          if (it.productId) {
            const product = productsById.get(it.productId);
            if (!product) throw new UserError(`الصنف «${it.name}» غير متوفر`);

            const isStrip = it.saleMode === "STRIP" && product.stripsPerBox > 1;
            const stockDeduction = isStrip
              ? Number((it.qty / product.stripsPerBox).toFixed(3))
              : it.qty;
            const unitPriceCents = isStrip
              ? (product.stripPriceCents ?? Math.round(product.priceCents / product.stripsPerBox))
              : product.priceCents;
            const unitCostCents = isStrip
              ? Math.round(product.costCents / product.stripsPerBox)
              : product.costCents;
            const productName = isStrip
              ? `${product.name} (شريط)`
              : product.stripsPerBox > 1
                ? `${product.name} (علبة)`
                : product.name;

            const needed = Number(((totalStockNeeded.get(product.id) ?? 0) + stockDeduction).toFixed(3));
            totalStockNeeded.set(product.id, needed);
            if (product.tracksStock && needed > Number(product.stockQty)) {
              throw new UserError(`نفدت الكمية المتوفرة من «${product.name}»`);
            }

            resolved.push({
              productId: product.id,
              productName,
              qty: it.qty,
              stockDeduction,
              unitPriceCents,
              unitCostCents,
              tracksStock: product.tracksStock,
            });
          } else {
            if (it.unitPriceCents <= 0) throw new UserError(`أدخل سعراً صالحاً للصنف «${it.name}»`);
            resolved.push({
              productId: null,
              productName: it.name,
              qty: it.qty,
              stockDeduction: 0,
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

        // Aggregate OrderItem by productId so @@unique([orderId, productId]) never collides when buying box + strip
        const orderItemMap = new Map<string, { productId: string | null; productName: string; qty: number; unitPriceCents: number }>();
        const customOrderItems: { productId: null; productName: string; qty: number; unitPriceCents: number }[] = [];
        for (const r of resolved) {
          if (!r.productId) {
            customOrderItems.push({ productId: null, productName: r.productName, qty: r.qty, unitPriceCents: r.unitPriceCents });
          } else {
            const prev = orderItemMap.get(r.productId);
            if (prev) {
              prev.qty = Number((prev.qty + r.stockDeduction).toFixed(3));
            } else {
              orderItemMap.set(r.productId, {
                productId: r.productId,
                productName: r.productName,
                qty: r.stockDeduction,
                unitPriceCents: r.unitPriceCents,
              });
            }
          }
        }

        const order = await tx.order.create({
          data: {
            branchId: user.branchId,
            tableId: null,
            waiterId: user.id,
            status: "PAID",
            items: {
              create: [...orderItemMap.values(), ...customOrderItems],
            },
          },
        });

        const inv = await tx.invoice.create({
          data: {
            branchId: user.branchId,
            number,
            clientUuid: data.clientUuid,
            orderId: order.id,
            tableName: data.method === "DEBT" ? "دين" : (data.label?.trim() || (user.businessType === "PHARMACY" ? "صرف صيدلية" : "بيع مباشر")),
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
            payments: {
              create: {
                method: data.method,
                provider: data.method === "DIGITAL" ? (data.provider ?? null) : null,
                amountCents: subtotal,
              },
            },
          },
        });

        if (data.method === "DEBT") {
          let resolvedDebtorId = data.debtorId && !data.debtorId.startsWith("local-") ? data.debtorId : undefined;
          if (resolvedDebtorId) {
            const found = await tx.debtor.findFirst({ where: { id: resolvedDebtorId, branchId: user.branchId }, select: { id: true } });
            if (!found) resolvedDebtorId = undefined;
          }
          if (!resolvedDebtorId && data.debtorName) {
            const byName =
              (await tx.debtor.findFirst({ where: { branchId: user.branchId, name: data.debtorName } })) ??
              (await tx.debtor.create({ data: { branchId: user.branchId, name: data.debtorName, balanceCents: 0 } }));
            resolvedDebtorId = byName.id;
          }
          if (!resolvedDebtorId) throw new UserError("اختر اسم الزبون من دفتر الديون");
          await recordDebtCharge(tx, {
            branchId: user.branchId,
            debtorId: resolvedDebtorId,
            invoiceId: inv.id,
            amountCents: subtotal,
            note: data.label?.trim() || `فاتورة #${number}`,
          });
        }

        for (const r of resolved) {
          if (!r.productId || !r.tracksStock) continue;
          await tx.product.update({ where: { id: r.productId }, data: { stockQty: { decrement: r.stockDeduction } } });
          await tx.inventoryMovement.create({
            data: {
              branchId: user.branchId,
              productId: r.productId,
              type: "SALE",
              qty: -r.stockDeduction,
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
    revalidatePath("/invoices/debts");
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
