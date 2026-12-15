import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { userCan } from "@/lib/permissions";
import { getBusinessConfig } from "@/lib/business";
import { startOfDay, todayYmd } from "@/lib/time";
import { createQuickSale, type QuickSaleInput } from "@/app/sell/actions";
import { createPurchase, type PurchaseInput } from "@/app/purchases/actions";
import { recordDebtCharge } from "@/lib/debt";

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const tableItemSchema = z.object({
  productId: z.string().uuid(),
  qty: z.number().positive().max(999),
});

const tableSaveSchema = z.object({
  tableId: z.string().uuid(),
  status: z.enum(["OCCUPIED", "AWAITING_PAYMENT"]).default("OCCUPIED"),
  items: z.array(tableItemSchema).max(100),
});

const tablePaySchema = z.object({
  clientUuid: z.string().uuid(),
  tableId: z.string().uuid(),
  method: z.enum(["CASH", "DIGITAL", "DEBT"]),
  provider: z.enum(["BANK_OF_PALESTINE", "PALPAY", "JAWWAL_PAY"]).optional(),
  debtorId: z.string().uuid().optional(),
  items: z.array(tableItemSchema).min(1).max(100),
});

const expenseSchema = z.object({
  clientUuid: z.string().uuid(),
  title: z.string().trim().min(1).max(80),
  amountCents: z.number().int().positive().max(2_000_000_000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(300).optional(),
});

const dateToInstant = (ymd: string) =>
  ymd === todayYmd() ? new Date() : new Date(startOfDay(ymd).getTime() + 12 * 3600_000);

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ ok: false, error: "يرجى تسجيل الدخول للمزامنة" }, { status: 401 });

  let body: { id?: string; kind?: string; payload?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const { kind, payload } = body;

  try {
    if (kind === "QUICK_SALE") {
      const r = await createQuickSale(payload as QuickSaleInput);
      if (r.error) return Response.json({ ok: false, error: r.error }, { status: 400 });
      return Response.json({ ok: true, invoiceId: r.invoiceId });
    }

    if (kind === "PURCHASE") {
      const r = await createPurchase(payload as PurchaseInput);
      if (r.error) return Response.json({ ok: false, error: r.error }, { status: 400 });
      return Response.json({ ok: true });
    }

    if (kind === "EXPENSE") {
      if (!userCan(user, "purchases:manage")) {
        return Response.json({ ok: false, error: "ليست لديك صلاحية للمصاريف" }, { status: 403 });
      }
      const parsed = expenseSchema.safeParse(payload);
      if (!parsed.success) return Response.json({ ok: false, error: "بيانات المصروف غير صالحة" }, { status: 400 });
      const e = parsed.data;
      try {
        const row = await db.expense.create({
          data: {
            branchId: user.branchId,
            clientUuid: e.clientUuid,
            title: e.title,
            amountCents: e.amountCents,
            spentAt: dateToInstant(e.date),
            notes: e.notes || null,
          },
        });
        await db.activityLog.create({
          data: {
            branchId: user.branchId,
            userId: user.id,
            action: "EXPENSE_CREATED",
            entity: "Expense",
            entityId: row.id,
            details: { title: e.title, amountCents: e.amountCents },
          },
        });
      } catch (err) {
        if (!isUnique(err)) throw err;
      }
      revalidatePath("/purchases");
      revalidatePath("/");
      return Response.json({ ok: true });
    }

    if (kind === "TABLE_ORDER_SAVE") {
      if (!userCan(user, "orders:write") || !getBusinessConfig(user.businessType).hasTables) {
        return Response.json({ ok: false, error: "خدمة الطاولات غير مفعلة" }, { status: 403 });
      }
      const parsed = tableSaveSchema.safeParse(payload);
      if (!parsed.success) return Response.json({ ok: false, error: "بيانات الطلب غير صالحة" }, { status: 400 });
      const data = parsed.data;

      await db.$transaction(async (tx) => {
        const table = await tx.diningTable.findFirst({
          where: { id: data.tableId, branchId: user.branchId, deleted: false },
        });
        if (!table) throw new Error("الطاولة غير موجودة");

        const existingOpen = await tx.order.findFirst({ where: { tableId: table.id, status: "OPEN" } });
        if (data.items.length === 0) {
          if (existingOpen) {
            await tx.orderItem.deleteMany({ where: { orderId: existingOpen.id } });
          }
          await tx.diningTable.update({ where: { id: table.id }, data: { status: "AVAILABLE" } });
          return;
        }

        const productIds = data.items.map((i) => i.productId);
        const products = await tx.product.findMany({
          where: { id: { in: productIds }, branchId: user.branchId, deleted: false },
        });
        const byId = new Map(products.map((p) => [p.id, p]));

        const order =
          existingOpen ??
          (await tx.order.create({ data: { branchId: user.branchId, tableId: table.id, waiterId: user.id } }));

        await tx.orderItem.deleteMany({ where: { orderId: order.id } });
        for (const it of data.items) {
          const p = byId.get(it.productId);
          if (!p) continue;
          await tx.orderItem.create({
            data: {
              orderId: order.id,
              productId: p.id,
              productName: p.name,
              qty: it.qty,
              unitPriceCents: p.priceCents,
            },
          });
        }
        await tx.diningTable.update({ where: { id: table.id }, data: { status: data.status } });
      });

      revalidatePath("/");
      revalidatePath(`/tables/${data.tableId}`);
      return Response.json({ ok: true });
    }

    if (kind === "TABLE_ORDER_PAY") {
      if (
        !userCan(user, "orders:write") ||
        !userCan(user, "payments:create") ||
        !getBusinessConfig(user.businessType).hasTables
      ) {
        return Response.json({ ok: false, error: "خدمة الطاولات غير مفعلة" }, { status: 403 });
      }
      const parsed = tablePaySchema.safeParse(payload);
      if (!parsed.success) return Response.json({ ok: false, error: "بيانات الفاتورة غير صالحة" }, { status: 400 });
      const data = parsed.data;

      const existingInv = await db.invoice.findUnique({ where: { clientUuid: data.clientUuid } });
      if (existingInv) {
        return Response.json({ ok: true, invoiceId: existingInv.id });
      }

      const invoice = await db.$transaction(
        async (tx) => {
          const table = await tx.diningTable.findFirst({
            where: { id: data.tableId, branchId: user.branchId, deleted: false },
          });
          if (!table) throw new Error("الطاولة غير موجودة");

          const products = await tx.product.findMany({
            where: { id: { in: data.items.map((i) => i.productId) }, branchId: user.branchId, deleted: false },
          });
          const byId = new Map(products.map((p) => [p.id, p]));

          let subtotal = 0;
          let cogs = 0;
          const resolved: {
            productId: string;
            productName: string;
            qty: number;
            unitPriceCents: number;
            unitCostCents: number;
            tracksStock: boolean;
          }[] = [];

          for (const it of data.items) {
            const p = byId.get(it.productId);
            if (!p) continue;
            subtotal += Math.round(it.qty * p.priceCents);
            cogs += Math.round(it.qty * p.costCents);
            resolved.push({
              productId: p.id,
              productName: p.name,
              qty: it.qty,
              unitPriceCents: p.priceCents,
              unitCostCents: p.costCents,
              tracksStock: p.tracksStock,
            });
          }
          if (resolved.length === 0 || subtotal <= 0) throw new Error("الطلب فارغ");

          await tx.$queryRaw`SELECT id FROM "Branch" WHERE id = ${user.branchId} FOR UPDATE`;
          const last = await tx.invoice.aggregate({ where: { branchId: user.branchId }, _max: { number: true } });
          const number = (last._max.number ?? 0) + 1;

          // Close any open order on this table if present, or create a paid order
          const openOrder = await tx.order.findFirst({ where: { tableId: table.id, status: "OPEN" } });
          let orderId: string;
          if (openOrder) {
            await tx.orderItem.deleteMany({ where: { orderId: openOrder.id } });
            for (const r of resolved) {
              await tx.orderItem.create({
                data: {
                  orderId: openOrder.id,
                  productId: r.productId,
                  productName: r.productName,
                  qty: r.qty,
                  unitPriceCents: r.unitPriceCents,
                },
              });
            }
            await tx.order.update({ where: { id: openOrder.id }, data: { status: "PAID" } });
            orderId = openOrder.id;
          } else {
            const createdOrder = await tx.order.create({
              data: {
                branchId: user.branchId,
                tableId: table.id,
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
            orderId = createdOrder.id;
          }

          const inv = await tx.invoice.create({
            data: {
              branchId: user.branchId,
              number,
              clientUuid: data.clientUuid,
              orderId,
              tableName: table.name,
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

          await tx.diningTable.update({ where: { id: table.id }, data: { status: "AVAILABLE" } });

          if (data.method === "DEBT" && data.debtorId) {
            await recordDebtCharge(tx, {
              branchId: user.branchId,
              debtorId: data.debtorId,
              invoiceId: inv.id,
              amountCents: subtotal,
              note: `${table.name} · فاتورة #${number}`,
            });
          }

          for (const r of resolved) {
            if (!r.tracksStock) continue;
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
              action: "PAYMENT",
              entity: "Invoice",
              entityId: inv.id,
              details: { number, method: data.method, totalCents: subtotal, offlineSynced: true },
            },
          });

          return inv;
        },
        { timeout: 15000, maxWait: 10000 },
      );

      revalidatePath("/");
      revalidatePath(`/tables/${data.tableId}`);
      revalidatePath("/invoices");
      return Response.json({ ok: true, invoiceId: invoice.id });
    }

    return Response.json({ ok: false, error: "نوع عملية غير معروف" }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "تعذّر المزامنة";
    return Response.json({ ok: false, error: msg }, { status: 400 });
  }
}
