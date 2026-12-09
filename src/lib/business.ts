export type BusinessType = "RESTAURANT" | "SHOP" | "PRODUCE";

export type BusinessOption = {
  value: BusinessType;
  label: string;
  shortLabel: string;
  description: string;
  hasTables: boolean;
  defaultUnit: string;
  itemsLabel: string;
  staffLabel: string;
};

export const BUSINESS_OPTIONS: readonly BusinessOption[] = [
  {
    value: "RESTAURANT",
    label: "مطعم / كافيه",
    shortLabel: "مطعم وكافيه",
    description: "واجهة طاولات وطلبات مفتوحة + منيو وبيع مباشر",
    hasTables: true,
    defaultUnit: "وجبة",
    itemsLabel: "المنيو",
    staffLabel: "قرصون / كاشير",
  },
  {
    value: "SHOP",
    label: "محل تجاري / بقالة",
    shortLabel: "محل وبقالة",
    description: "بيع مباشر وسريع، إدارة الأصناف والمخزون بدون طاولات",
    hasTables: false,
    defaultUnit: "قطعة",
    itemsLabel: "الأصناف",
    staffLabel: "كاشير",
  },
  {
    value: "PRODUCE",
    label: "بائع خضار / بيع سريع",
    shortLabel: "خضار وبيع سريع",
    description: "بيع سريع بالوزن (كيلو / جرام) أو بسعر حر بدون طاولات",
    hasTables: false,
    defaultUnit: "كيلو",
    itemsLabel: "الأصناف",
    staffLabel: "بائع / كاشير",
  },
] as const;

export const PRODUCT_UNITS = ["قطعة", "كيلو", "حبة", "عبوة", "كوب", "وجبة", "ربطة", "صندوق"] as const;

export function getBusinessConfig(type: BusinessType): BusinessOption {
  return BUSINESS_OPTIONS.find((b) => b.value === type) ?? BUSINESS_OPTIONS[1];
}

export function formatQty(qty: number | string | { toString(): string }): string {
  const n = typeof qty === "number" ? qty : Number(qty.toString());
  if (!Number.isFinite(n)) return "0";
  return Number(n.toFixed(3)).toString();
}
