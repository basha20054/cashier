"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, saleBlockedReason } from "@/lib/auth";
import { recordDebtCharge } from "@/lib/debt";

const itemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  qty: z.number().int().min(1).max(99),
  unitPriceCents: z.number().int().positive().max(100_000_000),
});

const createTicketSchema = z.object({
  clientUuid: z.string().uuid(),
  customerNote: z.string().trim().max(80).optional(),
  items: z.array(itemSchema).min(1).max(50),
});

const completeTicketSchema = z.object({
  ticketId: z.string().min(1).max(80),
  clientUuid: z.string().uuid(),
  method: z.enum(["CASH", "DIGITAL", "DEBT"]),
  provider: z.enum(["BANK_OF_PALESTINE", "PALPAY", "JAWWAL_PAY"]).optional(),
  debtorId: z.string().min(1).max(80).optional(),
  debtorName: z.string().trim().min(2).max(60).optional(),
});

export type ChargingTicketInput = z.input<typeof createTicketSchema>;
export type CompleteChargingInput = z.input<typeof completeTicketSchema>;

export async function createChargingTicket(
  input: ChargingTicketInput,
): Promise<{ id?: string; error?: string }> {
  const user = await requirePermission("orders:write");
  const parsed = createTicketSchema.safeParse(input);
  if (!parsed.success) return { error: "تحقق من الأجهزة والأسعار قبل بدء الشحن" };

  const data = parsed.data;
  const existing = await db.chargingTicket.findUnique({ where: { clientUuid: data.clientUuid } });
  if (existing && existing.branchId === user.branchId) {
    return { id: existing.id };
  }

  const totalCents = data.items.reduce((s, it) => s + it.qty * it.unitPriceCents, 0);
  if (totalCents <= 0) return { error: "إجمالي الشحن يجب أن يكون أكبر من صفر" };

  const created = await db.chargingTicket.create({
    data: {
      branchId: user.branchId,
      clientUuid: data.clientUuid,
      customerNote: data.customerNote || null,
      items: data.items,
      totalCents,
      status: "CHARGING",
    },
  });

  revalidatePath("/");
  return { id: created.id };
}

export async function completeChargingTicket(
  input: CompleteChargingInput,
): Promise<{ invoiceId?: string; error?: string }> {
  await requirePermission("orders:write");
  const user = await requirePermission("payments:create");
  const blocked = saleBlockedReason(user);
  if (blocked) return { error: blocked };
  const parsed = completeTicketSchema.safeParse(input);
  if (!parsed.success) return { error: "بيانات الدفع غير صالحة" };

  const data = parsed.data;
  if (data.method === "DEBT" && !data.debtorId && !data.debtorName) {
    return { error: "اختر اسم المدين من دفتر الديون" };
  }

  const existingInv = await db.invoice.findUnique({ where: { clientUuid: data.clientUuid } });
  if (existingInv && existingInv.branchId === user.branchId) {
    return { invoiceId: existingInv.id };
  }

  const ticket = await db.chargingTicket.findFirst({
    where: {
      branchId: user.branchId,
      OR: [{ id: data.ticketId }, { clientUuid: data.ticketId.replace(/^local-/, "") }],
    },
  });
  if (!ticket) return { error: "طلب الشحن غير موجود" };
  if (ticket.status !== "CHARGING") return { error: "تم إغلاق طلب الشحن مسبقاً" };

  const items = Array.isArray(ticket.items)
    ? (ticket.items as { name: string; qty: number; unitPriceCents: number }[])
    : [];
  if (items.length === 0) return { error: "لا توجد أجهزة في طلب الشحن" };

  const invoice = await db.$transaction(async (tx) => {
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
          create: items.map((it) => ({
            productId: null,
            productName: it.name,
            qty: it.qty,
            unitPriceCents: it.unitPriceCents,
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
        tableName: data.method === "DEBT" ? "دين" : "شحن جديد",
        subtotalCents: ticket.totalCents,
        taxCents: 0,
        totalCents: ticket.totalCents,
        cogsCents: 0,
        createdById: user.id,
        items: {
          create: items.map((it) => ({
            productId: null,
            productName: it.name,
            qty: it.qty,
            unitPriceCents: it.unitPriceCents,
            unitCostCents: 0,
          })),
        },
        payments: {
          create: {
            method: data.method,
            provider: data.method === "DIGITAL" ? (data.provider ?? null) : null,
            amountCents: ticket.totalCents,
          },
        },
      },
    });

    if (data.method === "DEBT") {
      let resolvedDebtorId = data.debtorId && !data.debtorId.startsWith("local-") ? data.debtorId : undefined;
      if (resolvedDebtorId) {
        const found = await tx.debtor.findFirst({
          where: { id: resolvedDebtorId, branchId: user.branchId },
          select: { id: true },
        });
        if (!found) resolvedDebtorId = undefined;
      }
      if (!resolvedDebtorId && data.debtorName) {
        const byName =
          (await tx.debtor.findFirst({ where: { branchId: user.branchId, name: data.debtorName } })) ??
          (await tx.debtor.create({ data: { branchId: user.branchId, name: data.debtorName, balanceCents: 0 } }));
        resolvedDebtorId = byName.id;
      }
      if (!resolvedDebtorId) throw new Error("اختر اسم المدين");

      await recordDebtCharge(tx, {
        branchId: user.branchId,
        debtorId: resolvedDebtorId,
        invoiceId: inv.id,
        amountCents: ticket.totalCents,
        note: ticket.customerNote || items.map((i) => i.name).join("، ").slice(0, 120),
      });
    }

    await tx.chargingTicket.update({
      where: { id: ticket.id },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    return inv;
  });

  revalidatePath("/");
  revalidatePath("/invoices");
  revalidatePath("/invoices/debts");
  return { invoiceId: invoice.id };
}

export async function cancelChargingTicket(ticketId: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requirePermission("orders:write");
  await db.chargingTicket.updateMany({
    where: {
      branchId: user.branchId,
      status: "CHARGING",
      OR: [{ id: ticketId }, { clientUuid: ticketId.replace(/^local-/, "") }],
    },
    data: { status: "CANCELLED" },
  });
  revalidatePath("/");
  return { ok: true };
}
