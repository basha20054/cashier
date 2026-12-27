import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getBusinessConfig } from "@/lib/business";
import { creditLeft } from "@/lib/debtor";
import { loadCreditLimits } from "@/lib/debtor-insights";
import AppShell from "@/components/AppShell";
import QuickSaleClient from "./QuickSaleClient";

export default async function SellPage() {
  await requirePermission("orders:write");
  const user = await requirePermission("payments:create");
  if (getBusinessConfig(user.businessType).hasTables) redirect("/");

  const [categories, debtorRows, limits] = await Promise.all([
    db.category.findMany({
      where: { branchId: user.branchId, deleted: false },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: {
        products: {
          where: { deleted: false, available: true },
          orderBy: { name: "asc" },
        },
      },
    }),
    db.debtor.findMany({
      where: { branchId: user.branchId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, balanceCents: true },
    }),
    loadCreditLimits(user.branchId),
  ]);
  // Only what is left of the limit goes to the browser: a seller must not see balances
  const debtors = debtorRows.map((d) => ({ id: d.id, name: d.name, creditLeftCents: creditLeft(limits.get(d.id), d.balanceCents) }));

  const isPharmacy = user.businessType === "PHARMACY";

  return (
    <AppShell user={user} title={isPharmacy ? "صرف دواء / بيع" : "بيع سريع"}>
      <QuickSaleClient
        businessType={user.businessType}
        branchName={user.branchName}
        cashierName={user.name}
        currency={user.currency}
        debtors={debtors}
        categories={categories
          .filter((c) => c.products.length > 0)
          .map((c) => ({
            id: c.id,
            name: c.name,
            products: c.products.map((p) => ({
              id: p.id,
              name: p.name,
              unit: p.unit,
              barcode: p.barcode,
              activeIngredient: p.activeIngredient,
              stripsPerBox: p.stripsPerBox,
              stripPriceCents: p.stripPriceCents,
              expiryDate: p.expiryDate ? p.expiryDate.toISOString().slice(0, 10) : null,
              priceCents: p.priceCents,
              tracksStock: p.tracksStock,
              stockQty: Number(p.stockQty),
            })),
          }))}
      />
    </AppShell>
  );
}
