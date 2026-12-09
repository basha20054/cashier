import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import AppShell from "@/components/AppShell";
import OfflineInvoiceClient from "./OfflineInvoiceClient";

export default async function OfflineInvoicePage() {
  const user = await requireUser();
  return (
    <AppShell user={user} title="إيصال محلي">
      <Suspense fallback={<div className="ck-card text-sm text-[#646b8c]">جارٍ التحميل...</div>}>
        <OfflineInvoiceClient />
      </Suspense>
    </AppShell>
  );
}
