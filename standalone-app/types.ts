export type BusinessType =
  | "RESTAURANT"
  | "SHOP"
  | "PRODUCE"
  | "PHARMACY"
  | "DEBT_BOOK"
  | "CHARGING_POINT";

export type CurrencyCode = "ILS" | "EUR";
export type LangCode = "ar" | "en" | "es";
export type PaymentMethod = "CASH" | "DIGITAL" | "DEBT";
export type PaymentProviderId = "BANK_OF_PALESTINE" | "PALPAY" | "JAWWAL_PAY";
export type TableStatus = "AVAILABLE" | "OCCUPIED" | "AWAITING_PAYMENT";

export type LocalAccount = {
  id: string;
  /** The person's own user id (the account id is the shop's); sent by the server */
  userId?: string;
  shopName: string;
  ownerName: string;
  phone?: string | null;
  username?: string;
  role?: "ADMIN" | "WAITER";
  isMarketer?: boolean;
  marketerCanAdmin?: boolean;
  marketerCanStaff?: boolean;
  businessType: BusinessType;
  currency: CurrencyCode;
  isTrial?: boolean;
  trialExpiresAt?: string | null;
  subscriptionPlan?: "TRIAL" | "BASIC" | "PRO";
  subscriptionEndDate?: string | null;
  isActive?: boolean;
  subscriptionSig?: string;
  /** Highest invoice number in the shop. A seller only holds their own invoices. */
  lastInvoiceNumber?: number;
  createdAt: string;
};

export type PendingSyncItem = {
  id: string;
  accountId: string;
  kind:
    | "SALE"
    | "DEBTOR_CREATE"
    | "DEBTOR_UPDATE"
    | "DEBT_PAY"
    | "EXPENSE"
    | "PURCHASE"
    | "PURCHASE_UPDATE"
    | "CATEGORY_CREATE"
    | "CATEGORY_UPDATE"
    | "CATEGORY_DELETE"
    | "PRODUCT_CREATE"
    | "PRODUCT_UPDATE"
    | "PRODUCT_DELETE"
    | "TABLE_CREATE"
    | "TABLE_DELETE"
    | "CHARGING_START"
    | "CURRENCY_CHANGE";
  payload: unknown;
};

export type AccountBackupPayload = {
  version: 2;
  exportedAt: string;
  exportedByAccountId: string;
  exportedByUsername?: string;
  account: LocalAccount;
  categories: Category[];
  products: Product[];
  tables: DiningTable[];
  invoices: Invoice[];
  debtors: Debtor[];
  debtEntries: DebtEntry[];
  chargingTickets: ChargingTicket[];
  expenses: Expense[];
  purchases: Purchase[];
};

export type MobileSnapshot = {
  lastInvoiceNumber?: number;
  categories: Category[];
  products: Product[];
  tables: DiningTable[];
  debtors: Debtor[];
  debtEntries: DebtEntry[];
  chargingTickets: ChargingTicket[];
  invoices: Invoice[];
  expenses: Expense[];
  purchases: Purchase[];
};

export type Category = {
  id: string;
  accountId: string;
  name: string;
};

export type Product = {
  id: string;
  accountId: string;
  categoryId: string;
  name: string;
  unit: string;
  priceCents: number;
  costCents: number;
  stockQty: number;
  tracksStock: boolean;
  barcode?: string;
  activeIngredient?: string;
  stripsPerBox?: number;
  stripPriceCents?: number;
  expiryDate?: string;
  imageUrl?: string;
  available: boolean;
};

export type DiningTable = {
  id: string;
  accountId: string;
  name: string;
  status: TableStatus;
  items: { productId: string; name: string; qty: number; unitPriceCents: number }[];
  /** The open order was entered on this device. The server does not have it. */
  localOrder?: boolean;
};

export type InvoiceItem = {
  productId?: string | null;
  name: string;
  qty: number;
  unitPriceCents: number;
  unitCostCents: number;
};

export type Invoice = {
  id: string;
  accountId: string;
  number: number;
  tableName: string;
  totalCents: number;
  cogsCents: number;
  method: PaymentMethod;
  provider?: PaymentProviderId;
  customerPhone?: string;
  status: "PAID" | "VOID";
  items: InvoiceItem[];
  createdAt: string;
};

export type Debtor = {
  id: string;
  accountId: string;
  name: string;
  phone?: string;
  balanceCents: number;
  /** Agreed debt limit. For a seller, what is left of it. */
  creditLimitCents?: number;
  /** Waiting for a payment since this time, while something is owed */
  owingSince?: string;
  createdAt: string;
  updatedAt: string;
};

export type DebtEntry = {
  id: string;
  accountId: string;
  debtorId: string;
  invoiceId?: string;
  amountCents: number; // negative = debt added, positive = payment
  method?: PaymentMethod;
  provider?: PaymentProviderId;
  note?: string;
  createdAt: string;
};

export type ChargingTicket = {
  id: string;
  accountId: string;
  customerNote?: string;
  items: { name: string; qty: number; unitPriceCents: number }[];
  totalCents: number;
  createdAt: string;
};

export type Expense = {
  id: string;
  accountId: string;
  title: string;
  amountCents: number;
  spentAt: string;
};

export type Purchase = {
  id: string;
  accountId: string;
  supplier: string;
  method: PaymentMethod;
  totalCents: number;
  paidCents: number;
  note?: string;
  purchasedAt: string;
};

export type ServerNotice = {
  id: string;
  kind: "UPDATE" | "INFO" | "WARNING";
  title: string;
  body: string;
  link: string | null;
  createdAt: string;
};

export type LocalDB = {
  accounts: LocalAccount[];
  activeAccountId: string | null;
  authToken?: string | null;
  deviceId?: string | null;
  pendingSync?: PendingSyncItem[];
  /** When this phone last finished sending its changes and taking the shop's latest data */
  lastSyncAt?: string | null;
  /** Changes the server refused for good (bad data), kept so the user can see what did not arrive */
  syncFailures?: { id: string; kind: PendingSyncItem["kind"]; error: string; at: string }[];
  /** When the server last failed to take this phone's changes (down or busy), cleared on success */
  lastSyncError?: { at: string; message: string } | null;
  /** Messages from the platform owner for this shop, for the bell */
  notices?: ServerNotice[];
  lang: LangCode;
  categories: Category[];
  products: Product[];
  tables: DiningTable[];
  invoices: Invoice[];
  debtors: Debtor[];
  debtEntries: DebtEntry[];
  chargingTickets: ChargingTicket[];
  expenses: Expense[];
  purchases: Purchase[];
};

export const BUSINESS_OPTIONS: {
  value: BusinessType;
  label: string;
  shortLabel: string;
  description: string;
  hasTables: boolean;
  defaultUnit: string;
}[] = [
  {
    value: "RESTAURANT",
    label: "مطعم / كافيه",
    shortLabel: "مطعم وكافيه",
    description: "واجهة طاولات وطلبات مفتوحة + منيو",
    hasTables: true,
    defaultUnit: "وجبة",
  },
  {
    value: "SHOP",
    label: "محل تجاري / بقالة",
    shortLabel: "محل وبقالة",
    description: "بيع مباشر وسريع، إدارة الأصناف والمخزون",
    hasTables: false,
    defaultUnit: "قطعة",
  },
  {
    value: "PRODUCE",
    label: "بائع خضار / بيع سريع",
    shortLabel: "خضار وبيع سريع",
    description: "بيع سريع بالوزن أو بسعر حر بدون طاولات",
    hasTables: false,
    defaultUnit: "كيلو",
  },
  {
    value: "PHARMACY",
    label: "صيدلية",
    shortLabel: "صيدلية",
    description: "بيع بالعلبة أو الشريط، باركود، وتنبيهات الصلاحية",
    hasTables: false,
    defaultUnit: "علبة",
  },
  {
    value: "DEBT_BOOK",
    label: "دفتر ديون مستقل",
    shortLabel: "دفتر الديون",
    description: "إضافة زبائن، تسجيل الديون بفواتير، سداد نقدي أو عبر التطبيقات",
    hasTables: false,
    defaultUnit: "حركة",
  },
  {
    value: "CHARGING_POINT",
    label: "دفتر نقطة شحن",
    shortLabel: "نقطة شحن",
    description: "جاري الشحن، تم الشحن (جوال، لابتوب، كشاف، باور بانك، ماكينة) + الديون",
    hasTables: false,
    defaultUnit: "شحنة",
  },
];

export const PAYMENT_PROVIDERS: {
  id: PaymentProviderId;
  label: string;
  logo: string;
}[] = [
  { id: "BANK_OF_PALESTINE", label: "بنك فلسطين", logo: "./banks/bank-of-palestine.png" },
  { id: "PALPAY", label: "بال بي", logo: "./banks/palpay.png" },
  { id: "JAWWAL_PAY", label: "جوال بي", logo: "./banks/jawwal-pay.jpg" },
];
