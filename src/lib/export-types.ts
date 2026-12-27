// Report names, kept apart from the Excel builder so the mobile app can use them too.
export const EXPORT_TYPES = {
  invoices: "الفواتير",
  sales: "المبيعات اليومية",
  purchases: "المشتريات",
  expenses: "المصروفات",
  payments: "طرق الدفع",
  full: "التقرير المالي الشامل",
} as const;
export type ExportType = keyof typeof EXPORT_TYPES;
