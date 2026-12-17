export type BusinessType = "RESTAURANT" | "SHOP" | "PRODUCE" | "PHARMACY" | "DEBT_BOOK" | "CHARGING_POINT";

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
    description: "واجهة طاولات وطلبات مفتوحة + منيو",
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
  {
    value: "PHARMACY",
    label: "صيدلية",
    shortLabel: "صيدلية",
    description: "بيع بالعلبة أو الشريط، باركود، مادة فعالة، وتنبيهات الصلاحية",
    hasTables: false,
    defaultUnit: "علبة",
    itemsLabel: "الأدوية",
    staffLabel: "صيدلي",
  },
  {
    value: "DEBT_BOOK",
    label: "دفتر ديون مستقل",
    shortLabel: "دفتر الديون",
    description: "واجهة مخصصة لدفتر الديون: إضافة زبائن، تسجيل الديون بفواتير، وسداد نقدي أو عبر التطبيقات",
    hasTables: false,
    defaultUnit: "حركة",
    itemsLabel: "الزبائن",
    staffLabel: "مسؤول الديون",
  },
  {
    value: "CHARGING_POINT",
    label: "دفتر نقطة شحن",
    shortLabel: "نقطة شحن",
    description: "شحن سريع (جوال، لابتوب، كشاف، باور بانك، ماكينة) + دفتر المدينين والتكاليف بدون تعقيد",
    hasTables: false,
    defaultUnit: "شحنة",
    itemsLabel: "المدينين",
    staffLabel: "مسؤول نقطة الشحن",
  },
] as const;

export const PRODUCT_UNITS = ["قطعة", "علبة", "شريط", "كيلو", "حبة", "عبوة", "كوب", "وجبة", "ربطة", "صندوق"] as const;

export function getBusinessConfig(type: BusinessType): BusinessOption {
  return BUSINESS_OPTIONS.find((b) => b.value === type) ?? BUSINESS_OPTIONS[1];
}

export function formatQty(qty: number | string | { toString(): string }): string {
  const n = typeof qty === "number" ? qty : Number(qty.toString());
  if (!Number.isFinite(n)) return "0";
  return Number(n.toFixed(3)).toString();
}

export function formatPharmacyStock(stockQty: number, stripsPerBox: number): string {
  if (stripsPerBox <= 1) return `${formatQty(stockQty)} علبة`;
  const totalStrips = Math.max(0, Math.round(stockQty * stripsPerBox));
  const boxes = Math.floor(totalStrips / stripsPerBox);
  const strips = totalStrips % stripsPerBox;
  if (boxes > 0 && strips > 0) return `${boxes} علبة و ${strips} شريط`;
  if (boxes > 0) return `${boxes} علبة`;
  return `${strips} شريط`;
}
