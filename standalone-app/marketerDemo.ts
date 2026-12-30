import {
  BUSINESS_OPTIONS,
  type BusinessType,
  type Category,
  type ChargingTicket,
  type DebtEntry,
  type Debtor,
  type DiningTable,
  type Expense,
  type Invoice,
  type LocalDB,
  type PaymentMethod,
  type PaymentProviderId,
  type Product,
  type Purchase,
} from "./types";
import { newId } from "./store";

type SeedProduct = {
  cat: string;
  name: string;
  unit: string;
  priceCents: number;
  costCents: number;
  stockQty?: number;
  tracksStock?: boolean;
  barcode?: string;
  stripsPerBox?: number;
  stripPriceCents?: number;
  activeIngredient?: string;
};

type DemoTemplate = {
  categories: string[];
  products: SeedProduct[];
  tables?: string[];
  openTables?: {
    name: string;
    status: "OCCUPIED" | "AWAITING_PAYMENT";
    items: { productName: string; qty: number }[];
  }[];
  debtors: { name: string; phone: string; owedCents: number; note: string }[];
  invoices: {
    tableName: string;
    method: PaymentMethod;
    provider?: PaymentProviderId;
    hoursAgo: number;
    items: { name: string; qty: number; unitPriceCents: number; unitCostCents: number }[];
  }[];
  expense?: { title: string; amountCents: number };
  chargingTickets?: {
    customerNote: string;
    items: { name: string; qty: number; unitPriceCents: number }[];
  }[];
};

const TEMPLATES: Record<BusinessType, DemoTemplate> = {
  RESTAURANT: {
    categories: ["مشروبات ساخنة", "مشروبات باردة", "وجبات سريعة", "حلويات"],
    products: [
      { cat: "مشروبات ساخنة", name: "قهوة تركي", unit: "كوب", priceCents: 600, costCents: 180 },
      { cat: "مشروبات ساخنة", name: "كابتشينو", unit: "كوب", priceCents: 1000, costCents: 300 },
      { cat: "مشروبات ساخنة", name: "شاي بالنعناع", unit: "كوب", priceCents: 500, costCents: 120 },
      { cat: "مشروبات باردة", name: "عصير برتقال طبيعي", unit: "كوب", priceCents: 1200, costCents: 450 },
      { cat: "مشروبات باردة", name: "موهيتو ليمون ونعناع", unit: "كوب", priceCents: 1400, costCents: 400 },
      { cat: "وجبات سريعة", name: "شاورما عربي دجاج", unit: "وجبة", priceCents: 2200, costCents: 950 },
      { cat: "وجبات سريعة", name: "برجر لحم مشوي", unit: "وجبة", priceCents: 2800, costCents: 1200 },
      { cat: "وجبات سريعة", name: "بطاطا مقلية", unit: "صحن", priceCents: 1000, costCents: 320 },
      { cat: "حلويات", name: "كنافة نابلسية", unit: "قطعة", priceCents: 1500, costCents: 600 },
      { cat: "حلويات", name: "تشيز كيك فراولة", unit: "قطعة", priceCents: 1800, costCents: 750 },
    ],
    tables: ["طاولة 1", "طاولة 2", "طاولة 3", "طاولة 4", "طاولة 5", "طاولة 6"],
    openTables: [
      {
        name: "طاولة 2",
        status: "OCCUPIED",
        items: [
          { productName: "كابتشينو", qty: 2 },
          { productName: "كنافة نابلسية", qty: 1 },
        ],
      },
      {
        name: "طاولة 4",
        status: "AWAITING_PAYMENT",
        items: [
          { productName: "شاورما عربي دجاج", qty: 2 },
          { productName: "عصير برتقال طبيعي", qty: 2 },
        ],
      },
    ],
    debtors: [
      { name: "أحمد (تجريبي)", phone: "0590000001", owedCents: 3500, note: "طلب عشاء وهمي" },
    ],
    invoices: [
      {
        tableName: "طاولة 1",
        method: "CASH",
        hoursAgo: 3,
        items: [
          { name: "قهوة تركي", qty: 2, unitPriceCents: 600, unitCostCents: 180 },
          { name: "تشيز كيك فراولة", qty: 1, unitPriceCents: 1800, unitCostCents: 750 },
        ],
      },
      {
        tableName: "طاولة 3",
        method: "DIGITAL",
        provider: "PALPAY",
        hoursAgo: 2,
        items: [
          { name: "برجر لحم مشوي", qty: 2, unitPriceCents: 2800, unitCostCents: 1200 },
          { name: "بطاطا مقلية", qty: 1, unitPriceCents: 1000, unitCostCents: 320 },
        ],
      },
      {
        tableName: "طاولة 5",
        method: "CASH",
        hoursAgo: 1,
        items: [
          { name: "شاورما عربي دجاج", qty: 1, unitPriceCents: 2200, unitCostCents: 950 },
          { name: "موهيتو ليمون ونعناع", qty: 1, unitPriceCents: 1400, unitCostCents: 400 },
        ],
      },
    ],
    expense: { title: "مشتريات حليب وخبز (وهمي)", amountCents: 4500 },
  },

  SHOP: {
    categories: ["مواد غذائية", "مشروبات", "منظفات", "مخبوزات"],
    products: [
      { cat: "مواد غذائية", name: "رز بسمتي 5 كجم", unit: "كيس", priceCents: 3500, costCents: 2800, stockQty: 24, tracksStock: true, barcode: "628100100001" },
      { cat: "مواد غذائية", name: "زيت ذرة 1.5 لتر", unit: "عبوة", priceCents: 1800, costCents: 1450, stockQty: 18, tracksStock: true, barcode: "628100100002" },
      { cat: "مواد غذائية", name: "سكر ناعم 1 كجم", unit: "كيس", priceCents: 700, costCents: 520, stockQty: 40, tracksStock: true, barcode: "628100100003" },
      { cat: "مواد غذائية", name: "حليب طويل الأمد", unit: "عبوة", priceCents: 650, costCents: 480, stockQty: 32, tracksStock: true, barcode: "628100100004" },
      { cat: "مشروبات", name: "مياه معدنية 1.5 لتر", unit: "عبوة", priceCents: 300, costCents: 160, stockQty: 60, tracksStock: true, barcode: "628100100005" },
      { cat: "مشروبات", name: "عصير مانجو", unit: "علبة", priceCents: 500, costCents: 320, stockQty: 28, tracksStock: true, barcode: "628100100006" },
      { cat: "منظفات", name: "مسحوق غسيل 2 كجم", unit: "عبوة", priceCents: 2400, costCents: 1850, stockQty: 14, tracksStock: true, barcode: "628100100007" },
      { cat: "منظفات", name: "سائل جلي ليمون", unit: "عبوة", priceCents: 900, costCents: 620, stockQty: 22, tracksStock: true, barcode: "628100100008" },
      { cat: "مخبوزات", name: "خبز طازج (ربطة)", unit: "ربطة", priceCents: 500, costCents: 350, stockQty: 30, tracksStock: true, barcode: "628100100009" },
      { cat: "مخبوزات", name: "بسكويت شوكولاتة", unit: "علبة", priceCents: 400, costCents: 250, stockQty: 35, tracksStock: true, barcode: "628100100010" },
    ],
    debtors: [
      { name: "أبو محمد (تجريبي)", phone: "0590000002", owedCents: 7500, note: "مواد غذائية شهرية (وهمي)" },
      { name: "أم خالد (تجريبي)", phone: "0590000003", owedCents: 2200, note: "مخبوزات ومنظفات (وهمي)" },
    ],
    invoices: [
      {
        tableName: "بيع مباشر",
        method: "CASH",
        hoursAgo: 4,
        items: [
          { name: "رز بسمتي 5 كجم", qty: 1, unitPriceCents: 3500, unitCostCents: 2800 },
          { name: "حليب طويل الأمد", qty: 2, unitPriceCents: 650, unitCostCents: 480 },
        ],
      },
      {
        tableName: "بيع مباشر",
        method: "DIGITAL",
        provider: "JAWWAL_PAY",
        hoursAgo: 2,
        items: [
          { name: "مسحوق غسيل 2 كجم", qty: 1, unitPriceCents: 2400, unitCostCents: 1850 },
          { name: "سائل جلي ليمون", qty: 1, unitPriceCents: 900, unitCostCents: 620 },
        ],
      },
      {
        tableName: "بيع مباشر",
        method: "CASH",
        hoursAgo: 1,
        items: [
          { name: "خبز طازج (ربطة)", qty: 2, unitPriceCents: 500, unitCostCents: 350 },
          { name: "بسكويت شوكولاتة", qty: 2, unitPriceCents: 400, unitCostCents: 250 },
        ],
      },
    ],
    expense: { title: "فاتورة كهرباء المحل (وهمي)", amountCents: 6000 },
  },

  PRODUCE: {
    categories: ["خضروات طازجة", "فواكه موسمية", "ورقيات"],
    products: [
      { cat: "خضروات طازجة", name: "بندورة بلدية", unit: "كيلو", priceCents: 500, costCents: 320, stockQty: 45, tracksStock: true },
      { cat: "خضروات طازجة", name: "خيار طازج", unit: "كيلو", priceCents: 450, costCents: 280, stockQty: 38, tracksStock: true },
      { cat: "خضروات طازجة", name: "بطاطا", unit: "كيلو", priceCents: 400, costCents: 250, stockQty: 60, tracksStock: true },
      { cat: "خضروات طازجة", name: "بصل أحمر", unit: "كيلو", priceCents: 350, costCents: 210, stockQty: 50, tracksStock: true },
      { cat: "فواكه موسمية", name: "تفاح أحمر", unit: "كيلو", priceCents: 900, costCents: 620, stockQty: 25, tracksStock: true },
      { cat: "فواكه موسمية", name: "موز", unit: "كيلو", priceCents: 800, costCents: 550, stockQty: 30, tracksStock: true },
      { cat: "فواكه موسمية", name: "برتقال", unit: "كيلو", priceCents: 600, costCents: 380, stockQty: 35, tracksStock: true },
      { cat: "ورقيات", name: "بقدونس طازج", unit: "ربطة", priceCents: 200, costCents: 100, stockQty: 25, tracksStock: true },
      { cat: "ورقيات", name: "نعناع أخضر", unit: "ربطة", priceCents: 200, costCents: 100, stockQty: 20, tracksStock: true },
    ],
    debtors: [
      { name: "أبو سامي (تجريبي)", phone: "0590000004", owedCents: 2800, note: "طلب خضار يومي (وهمي)" },
    ],
    invoices: [
      {
        tableName: "بيع مباشر",
        method: "CASH",
        hoursAgo: 3,
        items: [
          { name: "بندورة بلدية", qty: 2, unitPriceCents: 500, unitCostCents: 320 },
          { name: "خيار طازج", qty: 2, unitPriceCents: 450, unitCostCents: 280 },
          { name: "بقدونس طازج", qty: 2, unitPriceCents: 200, unitCostCents: 100 },
        ],
      },
      {
        tableName: "بيع مباشر",
        method: "DIGITAL",
        provider: "PALPAY",
        hoursAgo: 1,
        items: [
          { name: "تفاح أحمر", qty: 1.5, unitPriceCents: 900, unitCostCents: 620 },
          { name: "موز", qty: 2, unitPriceCents: 800, unitCostCents: 550 },
        ],
      },
    ],
    expense: { title: "أجرة نقل من الحسبة (وهمي)", amountCents: 3000 },
  },

  PHARMACY: {
    categories: ["مسكنات وخافض حرارة", "فيتامينات", "عناية يومية", "مضادات حساسية"],
    products: [
      { cat: "مسكنات وخافض حرارة", name: "باراسيتامول 500 ملجم", unit: "علبة", priceCents: 1200, costCents: 750, stockQty: 20, tracksStock: true, stripsPerBox: 2, stripPriceCents: 650, activeIngredient: "Paracetamol", barcode: "629100200001" },
      { cat: "مسكنات وخافض حرارة", name: "إيبوبروفين 400 ملجم", unit: "علبة", priceCents: 1600, costCents: 1050, stockQty: 15, tracksStock: true, stripsPerBox: 2, stripPriceCents: 850, activeIngredient: "Ibuprofen", barcode: "629100200002" },
      { cat: "فيتامينات", name: "فيتامين C فوار", unit: "علبة", priceCents: 2200, costCents: 1500, stockQty: 18, tracksStock: true, activeIngredient: "Ascorbic Acid", barcode: "629100200003" },
      { cat: "فيتامينات", name: "فيتامين D3 1000IU", unit: "علبة", priceCents: 3500, costCents: 2400, stockQty: 12, tracksStock: true, activeIngredient: "Cholecalciferol", barcode: "629100200004" },
      { cat: "عناية يومية", name: "كريم مرطب طبي", unit: "عبوة", priceCents: 2800, costCents: 1900, stockQty: 10, tracksStock: true, barcode: "629100200005" },
      { cat: "عناية يومية", name: "معقم يدين 250 مل", unit: "عبوة", priceCents: 1100, costCents: 650, stockQty: 26, tracksStock: true, barcode: "629100200006" },
      { cat: "مضادات حساسية", name: "لوراتادين 10 ملجم", unit: "علبة", priceCents: 1400, costCents: 900, stockQty: 16, tracksStock: true, stripsPerBox: 3, stripPriceCents: 500, activeIngredient: "Loratadine", barcode: "629100200007" },
      { cat: "مضادات حساسية", name: "شراب سعال عشبي", unit: "عبوة", priceCents: 2000, costCents: 1350, stockQty: 14, tracksStock: true, barcode: "629100200008" },
    ],
    debtors: [
      { name: "أبو إبراهيم (تجريبي)", phone: "0590000005", owedCents: 4200, note: "أدوية مزمنة (وهمي)" },
    ],
    invoices: [
      {
        tableName: "بيع مباشر",
        method: "CASH",
        hoursAgo: 2,
        items: [
          { name: "باراسيتامول 500 ملجم", qty: 1, unitPriceCents: 1200, unitCostCents: 750 },
          { name: "فيتامين C فوار", qty: 1, unitPriceCents: 2200, unitCostCents: 1500 },
        ],
      },
      {
        tableName: "بيع مباشر",
        method: "DIGITAL",
        provider: "PALPAY",
        hoursAgo: 1,
        items: [
          { name: "معقم يدين 250 مل", qty: 2, unitPriceCents: 1100, unitCostCents: 650 },
          { name: "لوراتادين 10 ملجم", qty: 1, unitPriceCents: 1400, unitCostCents: 900 },
        ],
      },
    ],
    expense: { title: "مستلزمات تغليف وأكياس (وهمي)", amountCents: 2500 },
  },

  DEBT_BOOK: {
    categories: ["عام"],
    products: [],
    debtors: [
      { name: "محمد خالد (تجريبي)", phone: "0590000011", owedCents: 15000, note: "سحب نقدي (وهمي)" },
      { name: "أبو يوسف (تجريبي)", phone: "0590000012", owedCents: 8500, note: "بضاعة بالآجل (وهمي)" },
      { name: "سالم علي (تجريبي)", phone: "0590000013", owedCents: 4000, note: "مشتريات متفرقة (وهمي)" },
      { name: "محل الأمل (تجريبي)", phone: "0590000014", owedCents: 22000, note: "رصيد افتتاحي (وهمي)" },
    ],
    invoices: [
      {
        tableName: "بيع سريع",
        method: "CASH",
        hoursAgo: 2,
        items: [{ name: "بيع حر تجريبي", qty: 1, unitPriceCents: 3000, unitCostCents: 0 }],
      },
      {
        tableName: "بيع سريع",
        method: "DIGITAL",
        provider: "JAWWAL_PAY",
        hoursAgo: 1,
        items: [{ name: "خدمة سريعة تجريبية", qty: 1, unitPriceCents: 1500, unitCostCents: 0 }],
      },
    ],
    expense: { title: "مصاريف قرطاسية (وهمي)", amountCents: 1500 },
  },

  CHARGING_POINT: {
    categories: ["خدمات شحن"],
    products: [],
    debtors: [
      { name: "خالد حسن (تجريبي)", phone: "0590000021", owedCents: 2500, note: "شحن لابتوب وجوال (وهمي)" },
      { name: "أبو طارق (تجريبي)", phone: "0590000022", owedCents: 1200, note: "شحن بطارية كشاف (وهمي)" },
    ],
    invoices: [
      {
        tableName: "نقطة شحن",
        method: "CASH",
        hoursAgo: 3,
        items: [
          { name: "شحن جوال", qty: 2, unitPriceCents: 500, unitCostCents: 0 },
          { name: "شحن لابتوب", qty: 1, unitPriceCents: 1000, unitCostCents: 0 },
        ],
      },
      {
        tableName: "نقطة شحن",
        method: "DIGITAL",
        provider: "PALPAY",
        hoursAgo: 1,
        items: [{ name: "شحن باور بانك", qty: 1, unitPriceCents: 700, unitCostCents: 0 }],
      },
    ],
    chargingTickets: [
      {
        customerNote: "عميل 1 (وهمي)",
        items: [{ name: "جوال", qty: 2, unitPriceCents: 500 }],
      },
      {
        customerNote: "عميل 2 (وهمي)",
        items: [{ name: "لابتوب", qty: 1, unitPriceCents: 1000 }],
      },
      {
        customerNote: "عميل 3 (وهمي)",
        items: [
          { name: "باور بانك", qty: 1, unitPriceCents: 700 },
          { name: "كشاف", qty: 1, unitPriceCents: 400 },
        ],
      },
    ],
    expense: { title: "صيانة أسلاك وشواحن (وهمي)", amountCents: 2000 },
  },
};

export function seedMarketerDemoIntoDB(
  db: LocalDB,
  accountId: string,
  businessType: BusinessType,
  viewRole: "ADMIN" | "WAITER",
): LocalDB {
  const tpl = TEMPLATES[businessType] ?? TEMPLATES.SHOP;
  const biz = BUSINESS_OPTIONS.find((b) => b.value === businessType) ?? BUSINESS_OPTIONS[1];
  const nowMs = Date.now();

  const categories: Category[] = tpl.categories.map((name) => ({
    id: newId(),
    accountId,
    name,
  }));
  const catByName = new Map(categories.map((c) => [c.name, c.id]));

  const products: Product[] = tpl.products
    .map((p) => {
      const categoryId = catByName.get(p.cat);
      if (!categoryId) return null;
      return {
        id: newId(),
        accountId,
        categoryId,
        name: p.name,
        unit: p.unit,
        priceCents: p.priceCents,
        costCents: p.costCents,
        stockQty: p.stockQty ?? 0,
        tracksStock: p.tracksStock ?? false,
        barcode: p.barcode,
        stripsPerBox: p.stripsPerBox,
        stripPriceCents: p.stripPriceCents,
        activeIngredient: p.activeIngredient,
        available: true,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const prodByName = new Map(products.map((p) => [p.name, p]));

  const tables: DiningTable[] = (tpl.tables ?? []).map((name) => {
    const open = tpl.openTables?.find((ot) => ot.name === name);
    if (!open) {
      return { id: newId(), accountId, name, status: "AVAILABLE", items: [] };
    }
    return {
      id: newId(),
      accountId,
      name,
      status: open.status,
      localOrder: true,
      items: open.items
        .map((it) => {
          const prod = prodByName.get(it.productName);
          if (!prod) return null;
          return {
            productId: prod.id,
            name: prod.name,
            qty: it.qty,
            unitPriceCents: prod.priceCents,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    };
  });

  let invNum = 1;
  const invoices: Invoice[] = [];
  for (const invTpl of tpl.invoices) {
    const totalCents = invTpl.items.reduce((s, it) => s + Math.round(it.qty * it.unitPriceCents), 0);
    const cogsCents = invTpl.items.reduce((s, it) => s + Math.round(it.qty * it.unitCostCents), 0);
    invoices.push({
      id: newId(),
      accountId,
      number: invNum++,
      tableName: invTpl.tableName,
      totalCents,
      cogsCents,
      method: invTpl.method,
      provider: invTpl.provider,
      status: "PAID",
      items: invTpl.items.map((it) => ({
        productId: prodByName.get(it.name)?.id ?? null,
        name: it.name,
        qty: it.qty,
        unitPriceCents: it.unitPriceCents,
        unitCostCents: it.unitCostCents,
      })),
      createdAt: new Date(nowMs - invTpl.hoursAgo * 3_600_000).toISOString(),
    });
  }

  const debtors: Debtor[] = [];
  const debtEntries: DebtEntry[] = [];
  for (const d of tpl.debtors) {
    const createdAt = new Date(nowMs - 86_400_000 * 2).toISOString();
    const debtorId = newId();
    const invId = newId();
    debtors.push({
      id: debtorId,
      accountId,
      name: d.name,
      phone: d.phone,
      balanceCents: -d.owedCents,
      owingSince: createdAt,
      createdAt,
      updatedAt: createdAt,
    });
    invoices.push({
      id: invId,
      accountId,
      number: invNum++,
      tableName: `دين - ${d.name}`,
      totalCents: d.owedCents,
      cogsCents: 0,
      method: "DEBT",
      customerPhone: d.phone,
      status: "PAID",
      items: [{ name: d.note, qty: 1, unitPriceCents: d.owedCents, unitCostCents: 0 }],
      createdAt,
    });
    debtEntries.push({
      id: newId(),
      accountId,
      debtorId,
      invoiceId: invId,
      amountCents: -d.owedCents,
      note: d.note,
      createdAt,
    });
  }

  const chargingTickets: ChargingTicket[] = (tpl.chargingTickets ?? []).map((tk, idx) => ({
    id: newId(),
    accountId,
    customerNote: tk.customerNote,
    items: tk.items,
    totalCents: tk.items.reduce((s, it) => s + it.qty * it.unitPriceCents, 0),
    createdAt: new Date(nowMs - (idx + 1) * 18 * 60_000).toISOString(),
  }));

  const expenses: Expense[] = tpl.expense
    ? [
        {
          id: newId(),
          accountId,
          title: tpl.expense.title,
          amountCents: tpl.expense.amountCents,
          spentAt: new Date(nowMs - 3_600_000).toISOString(),
        },
      ]
    : [];

  const purchases: Purchase[] = [];

  const effectiveRole: "ADMIN" | "WAITER" = businessType === "DEBT_BOOK" ? "ADMIN" : viewRole;

  return {
    ...db,
    accounts: db.accounts.map((a) =>
      a.id === accountId
        ? {
            ...a,
            shopName: `عرض تجريبي · ${biz.shortLabel}`,
            businessType,
            role: effectiveRole,
            isActive: true,
            isTrial: false,
            subscriptionPlan: "PRO",
            subscriptionEndDate: null,
            lastInvoiceNumber: invNum - 1,
          }
        : a,
    ),
    pendingSync: (db.pendingSync ?? []).filter((q) => q.accountId !== accountId),
    categories: [...db.categories.filter((x) => x.accountId !== accountId), ...categories],
    products: [...db.products.filter((x) => x.accountId !== accountId), ...products],
    tables: [...db.tables.filter((x) => x.accountId !== accountId), ...tables],
    invoices: [...db.invoices.filter((x) => x.accountId !== accountId), ...invoices],
    debtors: [...db.debtors.filter((x) => x.accountId !== accountId), ...debtors],
    debtEntries: [...db.debtEntries.filter((x) => x.accountId !== accountId), ...debtEntries],
    chargingTickets: [...db.chargingTickets.filter((x) => x.accountId !== accountId), ...chargingTickets],
    expenses: [...db.expenses.filter((x) => x.accountId !== accountId), ...expenses],
    purchases: [...db.purchases.filter((x) => x.accountId !== accountId), ...purchases],
  };
}
