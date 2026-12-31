"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission, saleBlockedReason } from "@/lib/auth";
import { recordDebtCharge } from "@/lib/debt";

class UserError extends Error {}
type Result = { error?: string };

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const ERR_RETRY = "تعذّر الحفظ، حاول مرة ثانية";

function refresh(tableId: string) {
  revalidatePath(`/tables/${tableId}`);
  revalidatePath("/tables");
  revalidatePath("/");
}

export async function addItem(tableId: string, productId: string): Promise<Result> {
  const user = await requirePermission("orders:write");
  try {
    await db.$transaction(async (tx) => {
      const table = await tx.diningTable.findFirst({ where: { id: tableId, branchId: user.branchId, deleted: false } });
      if (!table) throw new UserError("الطاولة غير موجودة");
      const product = await tx.product.findFirst({ where: { id: productId, branchId: user.branchId, deleted: false, available: true } });
      if (!product) throw new UserError("الصنف غير متوفر");
      const order =
        (await tx.order.findFirst({ where: { tableId, status: "OPEN" } })) ??
        (await tx.order.create({ data: { branchId: user.branchId, tableId, waiterId: user.id } }));
      const existing = await tx.orderItem.findUnique({ where: { orderId_productId: { orderId: order.id, productId } } });
      if (product.tracksStock && Number(existing?.qty ?? 0) + 1 > Number(product.stockQty)) throw new UserError("نفدت الكمية المتوفرة من هذا الصنف");
      if (existing) {
        if (Number(existing.qty) >= 99) throw new UserError("الحد الأقصى 99 للصنف الواحد");
        await tx.orderItem.update({ where: { id: existing.id }, data: { qty: { increment: 1 } } });
      } else {
        // The price is frozen on the line when added: later menu price changes never alter an open order.
        await tx.orderItem.create({ data: { orderId: order.id, productId, productName: product.name, qty: 1, unitPriceCents: product.priceCents } });
      }
      await tx.diningTable.update({ where: { id: tableId }, data: { status: "OCCUPIED" } });
    });
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    if (isUnique(e)) return { error: ERR_RETRY };
    throw e;
  }
  refresh(tableId);
  return {};
}

export async function setItemQty(itemId: string, qty: number): Promise<Result> {
  const user = await requirePermission("orders:write");
  const q = Math.trunc(qty);
  if (!Number.isFinite(q) || q > 99) return { error: "كمية غير صالحة" };
  let tableId = "";
  try {
    await db.$transaction(async (tx) => {
      const item = await tx.orderItem.findFirst({
        where: { id: itemId, order: { status: "OPEN", branchId: user.branchId } },
        include: { order: true },
      });
      if (!item || !item.order.tableId) throw new UserError("البند غير موجود أو الطلب مغلق");
      tableId = item.order.tableId;
      if (q <= 0) await tx.orderItem.delete({ where: { id: item.id } });
      else await tx.orderItem.update({ where: { id: item.id }, data: { qty: q } });
      const remaining = await tx.orderItem.count({ where: { orderId: item.orderId } });
      if (remaining === 0) await tx.diningTable.update({ where: { id: tableId }, data: { status: "AVAILABLE" } });
    });
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    throw e;
  }
  refresh(tableId);
  return {};
}

export async function requestBill(tableId: string): Promise<Result> {
  const user = await requirePermission("orders:write");
  const order = await db.order.findFirst({
    where: { tableId, status: "OPEN", branchId: user.branchId },
    include: { _count: { select: { items: true } } },
  });
  if (!order || order._count.items === 0) return { error: "لا يوجد طلب على هذه الطاولة" };
  await db.diningTable.updateMany({ where: { id: tableId, branchId: user.branchId }, data: { status: "AWAITING_PAYMENT" } });
  refresh(tableId);
  return {};
}

const paySchema = z.object({
  orderId: z.string().uuid(),
  method: z.enum(["CASH", "DIGITAL", "DEBT"]),
  clientUuid: z.string().uuid(),
  debtorId: z.string().uuid().optional(),
  provider: z.enum(["BANK_OF_PALESTINE", "PALPAY", "JAWWAL_PAY"]).optional(),
});

/**
 * Pays an order. One database transaction: invoice + items + payment + order closed +
 * table freed + stock movements. If anything fails, nothing is saved and the table stays open.
 * `clientUuid` makes it idempotent: the same request twice returns the same invoice.
 */
export async function payOrder(
  orderId: string,
  method: "CASH" | "DIGITAL" | "DEBT",
  clientUuid: string,
  debtorId?: string,
  provider?: string,
): Promise<Result & { invoiceId?: string }> {
  const user = await requirePermission("payments:create");
  const blocked = saleBlockedReason(user);
  if (blocked) return { error: blocked };
  const parsed = paySchema.safeParse({ orderId, method, clientUuid, debtorId, provider });
  if (!parsed.success) return { error: "بيانات غير صالحة" };
  if (method === "DEBT" && !parsed.data.debtorId) {
    return { error: "اختر اسم الزبون من دفتر الديون" };
  }

  const findDuplicate = async () => {
    const dup = await db.invoice.findUnique({ where: { clientUuid } });
    return dup && dup.branchId === user.branchId ? dup : null;
  };
  const already = await findDuplicate();
  if (already) return { invoiceId: already.id };

  try {
    const invoice = await db.$transaction(
      async (tx) => {
        // Lock the order row so two devices cannot pay it at the same time.
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
        const order = await tx.order.findFirst({
          where: { id: orderId, branchId: user.branchId },
          include: { table: true, items: { include: { product: true } } },
        });
        if (!order) throw new UserError("الطلب غير موجود");
        if (order.status !== "OPEN") throw new UserError("هذا الطلب مدفوع أو ملغى مسبقاً");
        if (order.items.length === 0) throw new UserError("الطلب فارغ");

        let subtotal = 0;
        let cogs = 0;
        for (const it of order.items) {
          const q = Number(it.qty);
          const cost = it.product?.costCents ?? 0;
          subtotal += Math.round(q * it.unitPriceCents);
          cogs += Math.round(q * cost); // cost frozen at the moment of sale
        }
        if (subtotal <= 0) throw new UserError("إجمالي الطلب صفر");

        // Per-branch invoice numbers: lock the branch row so numbers never repeat.
        await tx.$queryRaw`SELECT id FROM "Branch" WHERE id = ${user.branchId} FOR UPDATE`;
        const last = await tx.invoice.aggregate({ where: { branchId: user.branchId }, _max: { number: true } });
        const number = (last._max.number ?? 0) + 1;

        const inv = await tx.invoice.create({
          data: {
            branchId: user.branchId,
            number,
            clientUuid,
            orderId: order.id,
            tableName: order.table?.name ?? "بيع مباشر",
            subtotalCents: subtotal,
            taxCents: 0,
            totalCents: subtotal,
            cogsCents: cogs,
            createdById: user.id,
            items: {
              create: order.items.map((it) => ({
                productId: it.productId,
                productName: it.product?.name ?? it.productName ?? "صنف",
                qty: it.qty,
                unitPriceCents: it.unitPriceCents,
                unitCostCents: it.product?.costCents ?? 0,
              })),
            },
            payments: {
              create: {
                method,
                provider: method === "DIGITAL" ? (parsed.data.provider ?? null) : null,
                amountCents: subtotal,
              },
            },
          },
        });

        await tx.order.update({ where: { id: order.id }, data: { status: "PAID" } });
        if (order.tableId) await tx.diningTable.update({ where: { id: order.tableId }, data: { status: "AVAILABLE" } });

        if (method === "DEBT") {
          await recordDebtCharge(tx, {
            branchId: user.branchId,
            debtorId: parsed.data.debtorId!,
            invoiceId: inv.id,
            amountCents: subtotal,
            note: `${order.table?.name ?? "طاولة"} · فاتورة #${number}`,
          });
        }

        for (const it of order.items) {
          if (!it.productId || !it.product?.tracksStock) continue;
          await tx.product.update({ where: { id: it.productId }, data: { stockQty: { decrement: it.qty } } });
          await tx.inventoryMovement.create({
            data: { branchId: user.branchId, productId: it.productId, type: "SALE", qty: -Number(it.qty), unitCostCents: it.product.costCents, refId: inv.id },
          });
        }

        await tx.activityLog.create({
          data: { branchId: user.branchId, userId: user.id, action: "PAYMENT", entity: "Invoice", entityId: inv.id, details: { number, method, totalCents: subtotal } },
        });
        return inv;
      },
      { timeout: 15000, maxWait: 10000 },
    );
    revalidatePath("/tables/[id]", "page");
    revalidatePath("/tables");
    revalidatePath("/invoices/debts");
    revalidatePath("/");
    return { invoiceId: invoice.id };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    if (isUnique(e)) {
      // Lost a race with an identical request: return the invoice it created.
      const dup = await findDuplicate();
      if (dup) return { invoiceId: dup.id };
    }
    throw e;
  }
}
