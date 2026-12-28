"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { parseMoneyToCents } from "@/lib/money";
import { startOfDay, todayYmd } from "@/lib/time";

class UserError extends Error {}
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

const itemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  qty: z.number().positive().max(1_000_000),
  unitCost: z.string(),
  productId: z.string().uuid().nullable(),
});
const purchaseSchema = z.object({
  clientUuid: z.string().uuid(),
  supplier: z.string().trim().max(60),
  method: z.enum(["CASH", "DIGITAL"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(300),
  paidAmount: z.string().optional(),
  items: z.array(itemSchema).min(1).max(50),
});
export type PurchaseInput = z.input<typeof purchaseSchema>;

const dateToInstant = (ymd: string) => (ymd === todayYmd() ? new Date() : new Date(startOfDay(ymd).getTime() + 12 * 3600_000));

/**
 * Saves a purchase invoice. One transaction: purchase + lines + stock + average cost + movements.
 * Idempotent through clientUuid: sending the same purchase twice stores it once.
 */
export async function createPurchase(input: PurchaseInput): Promise<{ ok?: true; error?: string }> {
  const user = await requirePermission("purchases:manage");
  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { error: "تحقق من البيانات: لكل مادة اسم وكمية أكبر من صفر" };
  const p = parsed.data;

  const lines: { name: string; qty: number; unitCostCents: number; totalCents: number; productId: string | null }[] = [];
  for (const it of p.items) {
    const unit = parseMoneyToCents(it.unitCost);
    if (unit === null) return { error: `سعر الوحدة غير صالح للمادة «${it.name}»` };
    if (Math.abs(it.qty * 1000 - Math.round(it.qty * 1000)) > 1e-6) return { error: `الكمية لها 3 خانات عشرية كحد أقصى («${it.name}»)` };
    lines.push({ name: it.name, qty: it.qty, unitCostCents: unit, totalCents: Math.round(it.qty * unit), productId: it.productId });
  }
  const total = lines.reduce((s, l) => s + l.totalCents, 0);
  if (total >= 2_000_000_000) return { error: "المبلغ كبير جداً" };

  let paidCents = total;
  if (p.paidAmount !== undefined && p.paidAmount.trim() !== "") {
    const parsedPaid = parseMoneyToCents(p.paidAmount);
    if (parsedPaid === null || parsedPaid < 0) return { error: "مبلغ الدفعة الأولى غير صالح" };
    if (parsedPaid > total) return { error: "الدفعة الأولى لا يمكن أن تتجاوز إجمالي الفاتورة" };
    paidCents = parsedPaid;
  }

  const existing = await db.purchase.findUnique({ where: { clientUuid: p.clientUuid } });
  if (existing) return existing.branchId === user.branchId ? { ok: true } : { error: "تعذّر الحفظ" };

  try {
    await db.$transaction(
      async (tx) => {
        let supplierId: string | null = null;
        if (p.supplier) {
          const s =
            (await tx.supplier.findUnique({ where: { branchId_name: { branchId: user.branchId, name: p.supplier } } })) ??
            (await tx.supplier.create({ data: { branchId: user.branchId, name: p.supplier } }));
          supplierId = s.id;
        }
        const purchase = await tx.purchase.create({
          data: {
            branchId: user.branchId, clientUuid: p.clientUuid, supplierId, method: p.method, totalCents: total, paidCents,
            notes: p.notes || null, purchasedAt: dateToInstant(p.date), createdById: user.id,
            items: { create: lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitCostCents: l.unitCostCents, totalCents: l.totalCents })) },
          },
        });
        for (const l of lines) {
          if (!l.productId) continue;
          await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${l.productId} FOR UPDATE`;
          const product = await tx.product.findFirst({ where: { id: l.productId, branchId: user.branchId, deleted: false } });
          if (!product) throw new UserError(`الصنف المرتبط بالمادة «${l.name}» غير موجود`);
          if (!product.tracksStock) throw new UserError(`الصنف «${product.name}» غير مفعّل لتتبّع المخزون`);
          // Weighted average cost: (old stock x old cost + new qty x new cost) / total qty.
          const oldQty = Math.max(0, Number(product.stockQty));
          const newCost = oldQty > 0 ? Math.round((oldQty * product.costCents + l.qty * l.unitCostCents) / (oldQty + l.qty)) : l.unitCostCents;
          await tx.product.update({ where: { id: product.id }, data: { stockQty: { increment: l.qty }, costCents: newCost } });
          await tx.inventoryMovement.create({
            data: { branchId: user.branchId, productId: product.id, type: "PURCHASE", qty: l.qty, unitCostCents: l.unitCostCents, refId: purchase.id },
          });
        }
        await tx.activityLog.create({
          data: { branchId: user.branchId, userId: user.id, action: "PURCHASE_CREATED", entity: "Purchase", entityId: purchase.id, details: { totalCents: total, items: lines.length, method: p.method } },
        });
      },
      { timeout: 15000, maxWait: 10000 },
    );
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    if (isUnique(e)) {
      const again = await db.purchase.findUnique({ where: { clientUuid: p.clientUuid } });
      if (again) return { ok: true };
    }
    throw e;
  }
  revalidatePath("/purchases");
  revalidatePath("/menu");
  revalidatePath("/");
  return { ok: true };
}

export async function payPurchaseBalance(fd: FormData): Promise<void> {
  const user = await requirePermission("purchases:manage");
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
    return back("التعديل وسداد المشتريات ذات الدفعة الجزئية متاح لحساب المدير فقط");
  }
  const id = String(fd.get("id") ?? "");
  const amount = parseMoneyToCents(String(fd.get("amount") ?? ""));
  if (!id || amount === null || amount <= 0) return back("أدخل مبلغ سداد صالحاً");

  let errMsg: string | undefined;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Purchase" WHERE id = ${id} FOR UPDATE`;
    const p = await tx.purchase.findFirst({ where: { id, branchId: user.branchId } });
    if (!p) { errMsg = "فاتورة المشتريات غير موجودة"; return; }
    const remaining = p.totalCents - p.paidCents;
    if (remaining <= 0) { errMsg = "الفاتورة مدفوعة بالكامل مسبقاً"; return; }
    if (amount > remaining) { errMsg = "المبلغ أكبر من المتبقي على الفاتورة"; return; }

    await tx.purchase.update({ where: { id: p.id }, data: { paidCents: { increment: amount } } });
    await tx.activityLog.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        action: "PURCHASE_PAYMENT",
        entity: "Purchase",
        entityId: p.id,
        details: { amountCents: amount, remainingAfter: remaining - amount },
      },
    });
  });

  revalidatePath("/purchases");
  revalidatePath("/");
  back(errMsg);
}

export async function updatePartialPurchase(fd: FormData): Promise<void> {
  const user = await requirePermission("purchases:manage");
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
    return back("التعديل على المشتريات ذات الدفعة الجزئية متاح لحساب المدير فقط");
  }
  const id = String(fd.get("id") ?? "");
  const supplierName = String(fd.get("supplier") ?? "").trim().slice(0, 60);
  const methodRaw = String(fd.get("method") ?? "CASH");
  const method: "CASH" | "DIGITAL" | "DEBT" =
    methodRaw === "DIGITAL" ? "DIGITAL" : methodRaw === "DEBT" ? "DEBT" : "CASH";
  const totalCents = parseMoneyToCents(String(fd.get("total") ?? ""));
  const paidCents = parseMoneyToCents(String(fd.get("paid") ?? ""));

  if (!id || totalCents === null || totalCents <= 0 || paidCents === null || paidCents < 0) {
    return back("تحقق من مبلغ الإجمالي والمدفوع");
  }
  if (paidCents > totalCents) {
    return back("المبلغ المدفوع لا يمكن أن يتجاوز إجمالي الفاتورة");
  }

  let errMsg: string | undefined;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Purchase" WHERE id = ${id} FOR UPDATE`;
    const p = await tx.purchase.findFirst({ where: { id, branchId: user.branchId } });
    if (!p) { errMsg = "فاتورة المشتريات غير موجودة"; return; }
    if (p.paidCents >= p.totalCents) {
      errMsg = "يمكن تعديل الفواتير ذات الدفعة الجزئية فقط";
      return;
    }
    let supplierId: string | null = p.supplierId;
    if (supplierName) {
      const s =
        (await tx.supplier.findUnique({ where: { branchId_name: { branchId: user.branchId, name: supplierName } } })) ??
        (await tx.supplier.create({ data: { branchId: user.branchId, name: supplierName } }));
      supplierId = s.id;
    }
    await tx.purchase.update({
      where: { id: p.id },
      data: { supplierId, method, totalCents, paidCents },
    });
    await tx.activityLog.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        action: "PURCHASE_UPDATED",
        entity: "Purchase",
        entityId: p.id,
        details: { totalCents, paidCents, method, supplierName: supplierName || null },
      },
    });
  });

  revalidatePath("/purchases");
  revalidatePath("/");
  back(errMsg);
}

const back = (msg?: string) => redirect(msg ? `/purchases?e=${encodeURIComponent(msg)}` : "/purchases");
const expenseSchema = z.object({
  clientUuid: z.string().uuid(),
  title: z.string().trim().min(1).max(80),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(300),
});

export async function createExpense(fd: FormData): Promise<void> {
  const user = await requirePermission("purchases:manage");
  const parsed = expenseSchema.safeParse(Object.fromEntries(fd));
  const amount = parseMoneyToCents(String(fd.get("amount") ?? ""));
  if (!parsed.success || amount === null || amount <= 0) return back("تحقق من البند والمبلغ");
  const e = parsed.data;
  try {
    const row = await db.expense.create({
      data: { branchId: user.branchId, clientUuid: e.clientUuid, title: e.title, amountCents: amount, spentAt: dateToInstant(e.date), notes: e.notes || null },
    });
    await db.activityLog.create({ data: { branchId: user.branchId, userId: user.id, action: "EXPENSE_CREATED", entity: "Expense", entityId: row.id, details: { title: e.title, amountCents: amount } } });
  } catch (err) {
    if (!isUnique(err)) throw err; // same form submitted twice: stored once
  }
  revalidatePath("/purchases");
  back();
}

export async function deleteExpense(fd: FormData): Promise<void> {
  const user = await requirePermission("purchases:manage");
  const id = String(fd.get("id") ?? "");
  const row = await db.expense.findFirst({ where: { id, branchId: user.branchId } });
  if (row) {
    await db.$transaction([
      db.expense.delete({ where: { id } }),
      // The full record is kept in the activity log so the deletion stays reviewable.
      db.activityLog.create({ data: { branchId: user.branchId, userId: user.id, action: "EXPENSE_DELETED", entity: "Expense", entityId: id, details: { title: row.title, amountCents: row.amountCents, spentAt: row.spentAt.toISOString(), notes: row.notes } } }),
    ]);
  }
  revalidatePath("/purchases");
  back();
}
