"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { parseMoneyToCents } from "@/lib/money";

export async function payDebtor(fd: FormData): Promise<void> {
  const user = await requirePermission("reports:read");
  const debtorId = String(fd.get("debtorId") ?? "");
  const amountCents = parseMoneyToCents(String(fd.get("amount") ?? ""));
  const note = String(fd.get("note") ?? "").trim().slice(0, 120);

  if (!debtorId || amountCents === null || amountCents <= 0) {
    redirect(`/reports/debts/${debtorId}?e=${encodeURIComponent("أدخل مبلغاً صالحاً")}`);
  }

  const debtor = await db.debtor.findFirst({ where: { id: debtorId, branchId: user.branchId } });
  if (!debtor) redirect("/reports/debts");

  await db.$transaction([
    db.debtor.update({
      where: { id: debtor.id },
      data: { balanceCents: { decrement: amountCents } },
    }),
    db.debtEntry.create({
      data: {
        branchId: user.branchId,
        debtorId: debtor.id,
        amountCents: -amountCents,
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

  revalidatePath("/reports/debts");
  revalidatePath(`/reports/debts/${debtor.id}`);
  redirect(`/reports/debts/${debtor.id}`);
}
