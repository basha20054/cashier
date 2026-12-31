"use server";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { parseMoneyToCents } from "@/lib/money";
import { getPaymentProvider } from "@/lib/payment-providers";
import { saveDebtorDetails } from "@/lib/debtor-insights";

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

function safeBack(raw: FormDataEntryValue | null, fallback: string): string {
  const s = String(raw ?? "").trim();
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
}

export async function createDebtor(fd: FormData): Promise<void> {
  const user = await requirePermission("invoices:read_all");
  const back = safeBack(fd.get("redirectTo"), "/invoices/debts");
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  const phone = String(fd.get("phone") ?? "").trim().slice(0, 30) || null;

  if (name.length < 2 || name.length > 60) {
    redirect(`${back}?e=${encodeURIComponent("اكتب اسم الزبون (حرفين فأكثر)")}`);
  }

  try {
    await db.debtor.create({
      data: { branchId: user.branchId, name, phone, balanceCents: 0 },
    });
  } catch (e) {
    if (isUnique(e)) {
      redirect(`${back}?e=${encodeURIComponent("هذا الاسم موجود مسبقاً في دفتر الديون")}`);
    }
    throw e;
  }

  revalidatePath("/");
  revalidatePath("/invoices/debts");
  revalidatePath("/sell");
  redirect(back);
}

/** Phone and debt limit from the debtor page. Returns an error to show, or null. */
export async function updateDebtorAction(
  debtorId: string,
  details: { phone: string | null; creditLimitCents: number | null },
): Promise<string | null> {
  const user = await requirePermission("invoices:read_all");
  const phone = typeof details?.phone === "string" ? details.phone.trim().slice(0, 30) || null : null;
  const limit = details?.creditLimitCents ?? null;
  if (limit !== null && (!Number.isInteger(limit) || limit <= 0 || limit > 1_000_000_000)) return "سقف الدين غير صالح";
  const debtor = await db.debtor.findFirst({ where: { id: String(debtorId), branchId: user.branchId }, select: { id: true } });
  if (!debtor) return "الزبون غير موجود";
  await saveDebtorDetails(user.branchId, debtor.id, { phone, creditLimitCents: limit });
  revalidatePath("/");
  revalidatePath("/sell");
  revalidatePath("/invoices/debts");
  revalidatePath(`/invoices/debts/${debtor.id}`);
  return null;
}

export async function addDebtAction(fd: FormData): Promise<void> {
  const user = await requirePermission("invoices:read_all");
  const debtorId = String(fd.get("debtorId") ?? "");
  const back = safeBack(fd.get("redirectTo"), `/invoices/debts/${debtorId}`);
  const amountCents = parseMoneyToCents(String(fd.get("amount") ?? ""));
  const note = String(fd.get("note") ?? "").trim().slice(0, 120);

  if (!debtorId || amountCents === null || amountCents <= 0) {
    redirect(`${back}?e=${encodeURIComponent("أدخل مبلغ دين صالحاً")}`);
  }

  const debtor = await db.debtor.findFirst({ where: { id: debtorId, branchId: user.branchId } });
  if (!debtor) redirect(back);

  const label = note || "تسجيل دين";

  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Branch" WHERE id = ${user.branchId} FOR UPDATE`;
    const agg = await tx.invoice.aggregate({
      where: { branchId: user.branchId },
      _max: { number: true },
    });
    const number = (agg._max.number ?? 0) + 1;

    const order = await tx.order.create({
      data: {
        branchId: user.branchId,
        tableId: null,
        waiterId: user.id,
        status: "PAID",
        items: {
          create: [{ productId: null, productName: label, qty: 1, unitPriceCents: amountCents }],
        },
      },
    });

    const inv = await tx.invoice.create({
      data: {
        branchId: user.branchId,
        number,
        clientUuid: crypto.randomUUID(),
        orderId: order.id,
        tableName: `دين - ${debtor.name}`,
        subtotalCents: amountCents,
        taxCents: 0,
        totalCents: amountCents,
        cogsCents: 0,
        createdById: user.id,
        items: {
          create: [{ productId: null, productName: label, qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
        },
        payments: {
          create: [{ method: "DEBT", amountCents }],
        },
      },
    });

    await tx.debtor.update({
      where: { id: debtor.id },
      data: { balanceCents: { decrement: amountCents } },
    });

    await tx.debtEntry.create({
      data: {
        branchId: user.branchId,
        debtorId: debtor.id,
        invoiceId: inv.id,
        amountCents: -amountCents,
        note: label,
      },
    });

    await tx.activityLog.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        action: "DEBT_ADDED",
        entity: "Debtor",
        entityId: debtor.id,
        details: { name: debtor.name, amountCents, invoiceId: inv.id, invoiceNumber: number },
      },
    });
  });

  revalidatePath("/");
  revalidatePath("/invoices");
  revalidatePath("/invoices/debts");
  revalidatePath(`/invoices/debts/${debtor.id}`);
  redirect(back);
}

export async function payDebtor(fd: FormData): Promise<void> {
  const user = await requirePermission("invoices:read_all");
  const debtorId = String(fd.get("debtorId") ?? "");
  const back = safeBack(fd.get("redirectTo"), `/invoices/debts/${debtorId}`);
  const amountCents = parseMoneyToCents(String(fd.get("amount") ?? ""));
  const note = String(fd.get("note") ?? "").trim().slice(0, 120);
  const rawMethod = String(fd.get("method") ?? "CASH");
  const method = rawMethod === "DIGITAL" ? "DIGITAL" : "CASH";
  const rawProvider = String(fd.get("provider") ?? "").trim();
  const providerObj = method === "DIGITAL" ? getPaymentProvider(rawProvider) : null;

  if (!debtorId || amountCents === null || amountCents <= 0) {
    redirect(`${back}?e=${encodeURIComponent("أدخل مبلغاً صالحاً")}`);
  }
  if (method === "DIGITAL" && !providerObj) {
    redirect(`${back}?e=${encodeURIComponent("اختر التطبيق / البنك للدفع الإلكتروني")}`);
  }

  const debtor = await db.debtor.findFirst({ where: { id: debtorId, branchId: user.branchId } });
  if (!debtor) redirect("/invoices/debts");

  const defaultLabel = providerObj ? `سداد دين - ${providerObj.label}` : "سداد دين نقدي";
  const label = note || defaultLabel;

  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Branch" WHERE id = ${user.branchId} FOR UPDATE`;
    const agg = await tx.invoice.aggregate({
      where: { branchId: user.branchId },
      _max: { number: true },
    });
    const number = (agg._max.number ?? 0) + 1;

    const order = await tx.order.create({
      data: {
        branchId: user.branchId,
        tableId: null,
        waiterId: user.id,
        status: "PAID",
        items: {
          create: [{ productId: null, productName: label, qty: 1, unitPriceCents: amountCents }],
        },
      },
    });

    const inv = await tx.invoice.create({
      data: {
        branchId: user.branchId,
        number,
        clientUuid: crypto.randomUUID(),
        orderId: order.id,
        tableName: `سداد - ${debtor.name}`,
        subtotalCents: amountCents,
        taxCents: 0,
        totalCents: amountCents,
        cogsCents: 0,
        createdById: user.id,
        items: {
          create: [{ productId: null, productName: label, qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
        },
        payments: {
          create: [
            {
              method,
              provider: providerObj?.id ?? null,
              amountCents,
            },
          ],
        },
      },
    });

    await tx.debtor.update({
      where: { id: debtor.id },
      data: { balanceCents: { increment: amountCents } },
    });

    await tx.debtEntry.create({
      data: {
        branchId: user.branchId,
        debtorId: debtor.id,
        invoiceId: inv.id,
        amountCents,
        provider: providerObj?.id ?? null,
        note: label,
      },
    });

    await tx.activityLog.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        action: "DEBT_PAYMENT",
        entity: "Debtor",
        entityId: debtor.id,
        details: {
          name: debtor.name,
          amountCents,
          method,
          provider: providerObj?.id ?? null,
          invoiceId: inv.id,
          invoiceNumber: number,
        },
      },
    });
  });

  revalidatePath("/");
  revalidatePath("/invoices");
  revalidatePath("/invoices/debts");
  revalidatePath(`/invoices/debts/${debtor.id}`);
  redirect(back);
}

export async function addStoreCostAction(fd: FormData): Promise<void> {
  const user = await requirePermission("invoices:read_all");
  const title = String(fd.get("title") ?? "").trim().slice(0, 80);
  const amountCents = parseMoneyToCents(String(fd.get("amount") ?? ""));
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 120) || null;

  if (title.length < 2 || amountCents === null || amountCents <= 0) {
    redirect(`/invoices?e=${encodeURIComponent("أدخل بند التكلفة والمبلغ بشكل صحيح")}`);
  }

  await db.expense.create({
    data: {
      branchId: user.branchId,
      title,
      amountCents,
      notes,
    },
  });

  revalidatePath("/invoices");
  redirect("/invoices");
}
