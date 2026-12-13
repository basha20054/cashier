"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { parseMoneyToCents } from "@/lib/money";

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function createDebtor(fd: FormData): Promise<void> {
  const user = await requirePermission("invoices:read_all");
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 60) {
    redirect(`/invoices/debts?e=${encodeURIComponent("اكتب اسم الزبون (حرفين فأكثر)")}`);
  }

  try {
    await db.debtor.create({
      data: { branchId: user.branchId, name, balanceCents: 0 },
    });
  } catch (e) {
    if (isUnique(e)) {
      redirect(`/invoices/debts?e=${encodeURIComponent("هذا الاسم موجود مسبقاً في دفتر الديون")}`);
    }
    throw e;
  }

  revalidatePath("/invoices/debts");
  revalidatePath("/sell");
  redirect("/invoices/debts");
}

export async function payDebtor(fd: FormData): Promise<void> {
  const user = await requirePermission("invoices:read_all");
  const debtorId = String(fd.get("debtorId") ?? "");
  const amountCents = parseMoneyToCents(String(fd.get("amount") ?? ""));
  const note = String(fd.get("note") ?? "").trim().slice(0, 120);

  if (!debtorId || amountCents === null || amountCents <= 0) {
    redirect(`/invoices/debts/${debtorId}?e=${encodeURIComponent("أدخل مبلغاً صالحاً")}`);
  }

  const debtor = await db.debtor.findFirst({ where: { id: debtorId, branchId: user.branchId } });
  if (!debtor) redirect("/invoices/debts");

  await db.$transaction([
    db.debtor.update({
      where: { id: debtor.id },
      data: { balanceCents: { increment: amountCents } },
    }),
    db.debtEntry.create({
      data: {
        branchId: user.branchId,
        debtorId: debtor.id,
        amountCents,
        note: note || "دفعة سداد",
      },
    }),
    db.activityLog.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        action: "DEBT_PAYMENT",
        entity: "Debtor",
        entityId: debtor.id,
        details: { name: debtor.name, amountCents },
      },
    }),
  ]);

  revalidatePath("/invoices/debts");
  revalidatePath(`/invoices/debts/${debtor.id}`);
  redirect(`/invoices/debts/${debtor.id}`);
}
