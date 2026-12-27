import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { getBusinessConfig } from "@/lib/business";
import { creditLeft } from "@/lib/debtor";
import { loadCreditLimits } from "@/lib/debtor-insights";
import AppShell from "@/components/AppShell";
import OrderScreen from "./OrderScreen";

export default async function TablePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("tables:use");
  if (!getBusinessConfig(user.businessType).hasTables) redirect("/");
  const { id } = await params;
  const table = await db.diningTable.findFirst({ where: { id, branchId: user.branchId, deleted: false } });
  if (!table) notFound();

  const [order, categories, debtorRows, limits] = await Promise.all([
    db.order.findFirst({
      where: { tableId: id, status: "OPEN" },
      include: { items: { include: { product: true }, orderBy: { id: "asc" } } },
    }),
    db.category.findMany({
      where: { branchId: user.branchId, deleted: false },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { products: { where: { deleted: false, available: true }, orderBy: { name: "asc" } } },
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

  return (
    <AppShell user={user} title={table.name}>
      <OrderScreen
        table={{ id: table.id, name: table.name, status: table.status }}
        branchName={user.branchName}
        cashierName={user.name}
        debtors={debtors}
        orderId={order?.id ?? null}
        items={(order?.items ?? []).map((i) => ({
          id: i.id,
          productId: i.productId ?? "",
          name: i.product?.name ?? i.productName ?? "صنف",
          qty: Number(i.qty),
          unitPriceCents: i.unitPriceCents,
        }))}
        categories={categories
          .filter((c) => c.products.length > 0)
          .map((c) => ({
            id: c.id,
            name: c.name,
            products: c.products.map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, imageUrl: p.imageUrl })),
          }))}
      />
    </AppShell>
  );
}
