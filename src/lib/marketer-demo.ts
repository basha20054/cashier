import "server-only";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import { getBusinessConfig, type BusinessType } from "@/lib/business";
import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;

export const MARKETER_DEMO_BUSINESS_TYPES: readonly BusinessType[] = [
  "RESTAURANT",
  "SHOP",
  "PRODUCE",
  "PHARMACY",
  "DEBT_BOOK",
  "CHARGING_POINT",
] as const;

/**
 * A branch is safe for a FIELD_MARKETER sandbox ONLY if zero real users
 * (SUPER_ADMIN / ADMIN / WAITER) belong to it, and at most this marketer uses it.
 */
export async function isBranchIsolatedForMarketer(
  branchId: string,
  marketerUserId: string,
  tx: Tx | typeof db = db,
): Promise<boolean> {
  const nonMarketerCount = await tx.user.count({
    where: {
      branchId,
      role: { not: "FIELD_MARKETER" },
    },
  });
  if (nonMarketerCount > 0) return false;

  const otherMarketerCount = await tx.user.count({
    where: {
      branchId,
      id: { not: marketerUserId },
    },
  });
  return otherMarketerCount === 0;
}

/**
 * Ensures the given marketer has their own dedicated, isolated demo Branch.
 * - Never modifies any branch that belongs to a real subscriber or SUPER_ADMIN.
 * - Never creates additional subscriber accounts in /admin/users (since the user keeps role FIELD_MARKETER).
 * - Reuses the same single isolated branch across switches so the DB stays clean.
 */
export async function ensureMarketerDemoBranch(
  marketerId: string,
  businessType: BusinessType,
): Promise<{ branchId: string; branchName: string; isNewOrSwitched: boolean }> {
  const biz = getBusinessConfig(businessType);
  const demoBranchName = `عرض تجريبي · ${biz.shortLabel}`;

  const marketer = await db.user.findFirst({
    where: { id: marketerId, role: "FIELD_MARKETER", deleted: false, active: true },
    select: { id: true, branchId: true },
  });
  if (!marketer) {
    throw new Error("MARKETER_NOT_FOUND");
  }

  const isolated = await isBranchIsolatedForMarketer(marketer.branchId, marketer.id);
  if (!isolated) {
    const newBranch = await db.$transaction(async (tx) => {
      const created = await tx.branch.create({
        data: {
          name: demoBranchName,
          currency: "ILS",
          businessType,
          isTrial: false,
          subscriptionPlan: "PRO",
          isActive: true,
        },
        select: { id: true, name: true },
      });
      await tx.user.update({
        where: { id: marketer.id },
        data: { branchId: created.id },
      });
      return created;
    });
    return { branchId: newBranch.id, branchName: newBranch.name, isNewOrSwitched: true };
  }

  const current = await db.branch.findUnique({
    where: { id: marketer.branchId },
    select: { id: true, businessType: true, name: true },
  });
  if (!current) {
    throw new Error("DEMO_BRANCH_MISSING");
  }

  const isSwitched = current.businessType !== businessType;
  if (isSwitched || current.name !== demoBranchName) {
    await db.branch.update({
      where: { id: current.id },
      data: {
        name: demoBranchName,
        businessType,
        currency: "ILS",
        isTrial: false,
        subscriptionPlan: "PRO",
        isActive: true,
      },
    });
  }

  return { branchId: current.id, branchName: demoBranchName, isNewOrSwitched: isSwitched };
}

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
  openTables?: { name: string; status: "OCCUPIED" | "AWAITING_PAYMENT"; items: { productName: string; qty: number }[] }[];
  debtors: { name: string; phone: string; owedCents: number; note: string }[];
  invoices: {
    tableName: string;
    method: "CASH" | "DIGITAL" | "DEBT";
    provider?: string;
    items: { name: string; qty: number; unitPriceCents: number; unitCostCents: number }[];
    hoursAgo: number;
  }[];
  expense?: { title: string; amountCents: number };
  chargingTickets?: { customerNote: string; items: { name: string; qty: number; unitPriceCents: number }[] }[];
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
        items: [
          { name: "شحن باور بانك", qty: 1, unitPriceCents: 700, unitCostCents: 0 },
        ],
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

/**
 * Wipes and re-seeds ONLY an isolated marketer demo branch with realistic Arabic dummy data.
 * Uses batch writes + generous transaction timeout so it never times out on serverless Postgres.
 */
export async function resetAndSeedMarketerDemoBranch(
  branchId: string,
  marketerUserId: string,
  businessType: BusinessType,
): Promise<void> {
  const tpl = TEMPLATES[businessType] ?? TEMPLATES.SHOP;

  await db.$transaction(
    async (tx) => {
      const safe = await isBranchIsolatedForMarketer(branchId, marketerUserId, tx);
      if (!safe) {
        throw new Error("SECURITY_BLOCK_NON_ISOLATED_BRANCH");
      }

      // Clear previous demo data inside this isolated sandbox branch only.
      await tx.invoiceItem.deleteMany({ where: { invoice: { branchId } } });
      await tx.payment.deleteMany({ where: { invoice: { branchId } } });
      await tx.invoice.deleteMany({ where: { branchId } });
      await tx.orderItem.deleteMany({ where: { order: { branchId } } });
      await tx.order.deleteMany({ where: { branchId } });
      await tx.inventoryMovement.deleteMany({ where: { branchId } });
      await tx.purchaseItem.deleteMany({ where: { purchase: { branchId } } });
      await tx.purchase.deleteMany({ where: { branchId } });
      await tx.supplier.deleteMany({ where: { branchId } });
      await tx.expense.deleteMany({ where: { branchId } });
      await tx.debtEntry.deleteMany({ where: { branchId } });
      await tx.debtor.deleteMany({ where: { branchId } });
      await tx.chargingTicket.deleteMany({ where: { branchId } });
      await tx.diningTable.deleteMany({ where: { branchId } });
      await tx.product.deleteMany({ where: { branchId } });
      await tx.category.deleteMany({ where: { branchId } });

      // Batch-create categories, products, and tables to stay fast over serverless DB connections.
      const catRows = tpl.categories.map((name, i) => ({
        id: crypto.randomUUID(),
        branchId,
        name,
        sortOrder: i,
      }));
      if (catRows.length > 0) {
        await tx.category.createMany({ data: catRows });
      }
      const catMap = new Map(catRows.map((c) => [c.name, c.id]));

      const prodRows = tpl.products
        .map((p) => {
          const categoryId = catMap.get(p.cat);
          if (!categoryId) return null;
          return {
            id: crypto.randomUUID(),
            branchId,
            categoryId,
            name: p.name,
            unit: p.unit,
            priceCents: p.priceCents,
            costCents: p.costCents,
            stockQty: p.stockQty ?? 0,
            tracksStock: p.tracksStock ?? false,
            barcode: p.barcode ?? null,
            stripsPerBox: p.stripsPerBox ?? 1,
            stripPriceCents: p.stripPriceCents ?? null,
            activeIngredient: p.activeIngredient ?? null,
            available: true,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (prodRows.length > 0) {
        await tx.product.createMany({ data: prodRows });
      }
      const productMap = new Map(prodRows.map((p) => [p.name, { id: p.id, priceCents: p.priceCents }]));

      const tableRows = (tpl.tables ?? []).map((name) => {
        const open = tpl.openTables?.find((ot) => ot.name === name);
        return {
          id: crypto.randomUUID(),
          branchId,
          name,
          status: open ? open.status : ("AVAILABLE" as const),
        };
      });
      if (tableRows.length > 0) {
        await tx.diningTable.createMany({ data: tableRows });
      }
      const tableMap = new Map(tableRows.map((t) => [t.name, t.id]));

      const ordersToInsert: {
        id: string;
        branchId: string;
        tableId: string | null;
        waiterId: string;
        status: "OPEN" | "PAID";
        createdAt: Date;
      }[] = [];
      const orderItemsToInsert: {
        id: string;
        orderId: string;
        productId: string | null;
        productName: string;
        qty: number;
        unitPriceCents: number;
      }[] = [];
      const invoicesToInsert: {
        id: string;
        branchId: string;
        number: number;
        clientUuid: string;
        orderId: string;
        tableName: string;
        status: "PAID";
        subtotalCents: number;
        taxCents: number;
        totalCents: number;
        cogsCents: number;
        createdAt: Date;
        createdById: string;
      }[] = [];
      const invoiceItemsToInsert: {
        id: string;
        invoiceId: string;
        productId: string | null;
        productName: string;
        qty: number;
        unitPriceCents: number;
        unitCostCents: number;
      }[] = [];
      const paymentsToInsert: {
        id: string;
        invoiceId: string;
        method: "CASH" | "DIGITAL" | "DEBT";
        provider: string | null;
        amountCents: number;
        createdAt: Date;
      }[] = [];
      const debtorsToInsert: {
        id: string;
        branchId: string;
        name: string;
        phone: string;
        balanceCents: number;
        createdAt: Date;
      }[] = [];
      const debtEntriesToInsert: {
        id: string;
        branchId: string;
        debtorId: string;
        invoiceId: string;
        amountCents: number;
        note: string;
        createdAt: Date;
      }[] = [];

      const nowMs = Date.now();
      const nowDate = new Date(nowMs);

      if (tpl.openTables) {
        for (const ot of tpl.openTables) {
          const tableId = tableMap.get(ot.name);
          if (!tableId) continue;
          const orderId = crypto.randomUUID();
          ordersToInsert.push({
            id: orderId,
            branchId,
            tableId,
            waiterId: marketerUserId,
            status: "OPEN",
            createdAt: nowDate,
          });
          for (const it of ot.items) {
            const prod = productMap.get(it.productName);
            if (!prod) continue;
            orderItemsToInsert.push({
              id: crypto.randomUUID(),
              orderId,
              productId: prod.id,
              productName: it.productName,
              qty: it.qty,
              unitPriceCents: prod.priceCents,
            });
          }
        }
      }

      let invNumber = 1;
      for (const invTpl of tpl.invoices) {
        const subtotal = invTpl.items.reduce((s, it) => s + Math.round(it.qty * it.unitPriceCents), 0);
        const cogs = invTpl.items.reduce((s, it) => s + Math.round(it.qty * it.unitCostCents), 0);
        const createdAt = new Date(nowMs - invTpl.hoursAgo * 3_600_000);
        const orderId = crypto.randomUUID();
        const invoiceId = crypto.randomUUID();

        ordersToInsert.push({
          id: orderId,
          branchId,
          tableId: null,
          waiterId: marketerUserId,
          status: "PAID",
          createdAt,
        });
        for (const it of invTpl.items) {
          const prodId = productMap.get(it.name)?.id ?? null;
          orderItemsToInsert.push({
            id: crypto.randomUUID(),
            orderId,
            productId: prodId,
            productName: it.name,
            qty: it.qty,
            unitPriceCents: it.unitPriceCents,
          });
          invoiceItemsToInsert.push({
            id: crypto.randomUUID(),
            invoiceId,
            productId: prodId,
            productName: it.name,
            qty: it.qty,
            unitPriceCents: it.unitPriceCents,
            unitCostCents: it.unitCostCents,
          });
        }
        invoicesToInsert.push({
          id: invoiceId,
          branchId,
          number: invNumber++,
          clientUuid: crypto.randomUUID(),
          orderId,
          tableName: invTpl.tableName,
          status: "PAID",
          subtotalCents: subtotal,
          taxCents: 0,
          totalCents: subtotal,
          cogsCents: cogs,
          createdAt,
          createdById: marketerUserId,
        });
        paymentsToInsert.push({
          id: crypto.randomUUID(),
          invoiceId,
          method: invTpl.method,
          provider: invTpl.provider ?? null,
          amountCents: subtotal,
          createdAt,
        });
      }

      for (const d of tpl.debtors) {
        const createdAt = new Date(nowMs - 86_400_000 * 2);
        const debtorId = crypto.randomUUID();
        const orderId = crypto.randomUUID();
        const invoiceId = crypto.randomUUID();

        debtorsToInsert.push({
          id: debtorId,
          branchId,
          name: d.name,
          phone: d.phone,
          // Negative balance = debtor owes the shop (matches src/app/invoices/debts/actions.ts).
          balanceCents: -d.owedCents,
          createdAt,
        });
        ordersToInsert.push({
          id: orderId,
          branchId,
          tableId: null,
          waiterId: marketerUserId,
          status: "PAID",
          createdAt,
        });
        orderItemsToInsert.push({
          id: crypto.randomUUID(),
          orderId,
          productId: null,
          productName: d.note,
          qty: 1,
          unitPriceCents: d.owedCents,
        });
        invoicesToInsert.push({
          id: invoiceId,
          branchId,
          number: invNumber++,
          clientUuid: crypto.randomUUID(),
          orderId,
          tableName: `دين - ${d.name}`,
          status: "PAID",
          subtotalCents: d.owedCents,
          taxCents: 0,
          totalCents: d.owedCents,
          cogsCents: 0,
          createdAt,
          createdById: marketerUserId,
        });
        invoiceItemsToInsert.push({
          id: crypto.randomUUID(),
          invoiceId,
          productId: null,
          productName: d.note,
          qty: 1,
          unitPriceCents: d.owedCents,
          unitCostCents: 0,
        });
        paymentsToInsert.push({
          id: crypto.randomUUID(),
          invoiceId,
          method: "DEBT",
          provider: null,
          amountCents: d.owedCents,
          createdAt,
        });
        debtEntriesToInsert.push({
          id: crypto.randomUUID(),
          branchId,
          debtorId,
          invoiceId,
          amountCents: -d.owedCents,
          note: d.note,
          createdAt,
        });
      }

      if (debtorsToInsert.length > 0) await tx.debtor.createMany({ data: debtorsToInsert });
      if (ordersToInsert.length > 0) await tx.order.createMany({ data: ordersToInsert });
      if (orderItemsToInsert.length > 0) await tx.orderItem.createMany({ data: orderItemsToInsert });
      if (invoicesToInsert.length > 0) await tx.invoice.createMany({ data: invoicesToInsert });
      if (invoiceItemsToInsert.length > 0) await tx.invoiceItem.createMany({ data: invoiceItemsToInsert });
      if (paymentsToInsert.length > 0) await tx.payment.createMany({ data: paymentsToInsert });
      if (debtEntriesToInsert.length > 0) await tx.debtEntry.createMany({ data: debtEntriesToInsert });

      if (tpl.chargingTickets && tpl.chargingTickets.length > 0) {
        await tx.chargingTicket.createMany({
          data: tpl.chargingTickets.map((tk, i) => ({
            branchId,
            clientUuid: crypto.randomUUID(),
            customerNote: tk.customerNote,
            items: tk.items,
            totalCents: tk.items.reduce((s, it) => s + it.qty * it.unitPriceCents, 0),
            status: "CHARGING",
            createdAt: new Date(nowMs - (i + 1) * 18 * 60_000),
          })),
        });
      }

      if (tpl.expense) {
        await tx.expense.create({
          data: {
            branchId,
            title: tpl.expense.title,
            amountCents: tpl.expense.amountCents,
            clientUuid: crypto.randomUUID(),
            spentAt: new Date(nowMs - 3_600_000),
          },
        });
      }
    },
    { maxWait: 10_000, timeout: 25_000 },
  );
}
