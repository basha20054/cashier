export const CURRENT_APP_VERSION = "1.1.0";
export const CURRENT_APP_BUILD = 1;

export type NotifyMessage = { title: string; body: string };

export type TrackedReceipt = {
  id: string;
  shopName: string;
  planLabel: string;
  cycleLabel: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  notified: boolean;
  createdAt: string;
};

const RECEIPTS_KEY = "cashier_tracked_receipts_v1";
const NOTIFIED_BUILD_KEY = "cashier_notified_update_build_v1";

export function loadTrackedReceipts(): TrackedReceipt[] {
  try {
    const raw = localStorage.getItem(RECEIPTS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveTrackedReceipts(list: TrackedReceipt[]): void {
  try {
    localStorage.setItem(RECEIPTS_KEY, JSON.stringify(list.slice(-15)));
  } catch {
    // ignore storage errors
  }
}

export function addTrackedReceipt(item: Omit<TrackedReceipt, "status" | "notified" | "createdAt">): void {
  const list = loadTrackedReceipts().filter((r) => r.id !== item.id);
  list.push({
    ...item,
    status: "PENDING",
    notified: false,
    createdAt: new Date().toISOString(),
  });
  saveTrackedReceipts(list);
}

export function getNotifiedUpdateBuild(): number {
  try {
    const n = Number(localStorage.getItem(NOTIFIED_BUILD_KEY) ?? "0");
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

export function setNotifiedUpdateBuild(build: number): void {
  try {
    localStorage.setItem(NOTIFIED_BUILD_KEY, String(build));
  } catch {
    // ignore
  }
}

export function buildRotatingMessages(params: {
  loggedIn: boolean;
  shopName: string;
  salesText: string;
  invoicesCount: number;
  debtText: string;
}): NotifyMessage[] {
  const { loggedIn, shopName, salesText, invoicesCount, debtText } = params;
  if (loggedIn) {
    return [
      {
        title: `ملخص يومك · ${shopName}`,
        body: `مبيعات اليوم: ${salesText} · الفواتير: ${invoicesCount}. افتح كاشير لمتابعة حساباتك!`,
      },
      {
        title: `متابعة الديون · ${shopName}`,
        body: `إجمالي الديون المستحقة الآن: ${debtText}. راجع دفتر الديون وتابع الزبائن المتأخرين بسهولة.`,
      },
      {
        title: `نصيحة سريعة · ${shopName}`,
        body: "لا تنسَ تسجيل مصاريفك اليومية والمشتريات أولاً بأول لتحصل على صافي ربح دقيق.",
      },
      {
        title: "بياناتك في أمان تام",
        body: "كل فواتيرك تُحفظ محلياً وتُزامن تلقائياً مع حسابك فور توفر الإنترنت.",
      },
      {
        title: `إحصائيات ${shopName}`,
        body: `عدد فواتير اليوم: ${invoicesCount} بإجمالي ${salesText}. استمر بمتابعة نشاط محلك!`,
      },
      {
        title: "تقارير Excel جاهزة",
        body: "يمكنك تصدير تقارير المبيعات والمصاريف بصيغة Excel ومشاركتها بضغطة زر.",
      },
      {
        title: "نسخة احتياطية سريعة",
        body: "احتفظ بنسخة احتياطية إضافية من قسم المزيد للاطمئنان الكامل على حساباتك.",
      },
      {
        title: `أداؤك اليوم · ${shopName}`,
        body: `المبيعات: ${salesText} | الديون: ${debtText}. نتمنى لك يوماً مليئاً بالرزق والتوفيق!`,
      },
    ];
  }

  return [
    {
      title: "كاشير · ابدأ شهرك المجاني",
      body: "نظّم مبيعاتك وفواتيرك ودفتر الديون بسهولة وبدون إنترنت! جرّب النظام مجاناً لمدة 14 يوماً.",
    },
    {
      title: "وداعاً للدفاتر الورقية!",
      body: "سجّل كل فاتورة ودين وسداد بضغطة زر، واعرف أرباحك الصافية بدقة في أي لحظة.",
    },
    {
      title: "يعمل حتى بدون إنترنت",
      body: "انقطع النت؟ لا مشكلة! كاشير يستمر في البيع وإصدار الفواتير ويزامنها تلقائياً لاحقاً.",
    },
    {
      title: "دفتر ديون ذكي",
      body: "أضف زبائنك، حدّد سقف الدين، وأرسل كشف حساب مرتب عبر واتساب بضغطة واحدة.",
    },
    {
      title: "مصمّم خصيصاً لنشاطك",
      body: "مطعم، سوبرماركت، خضار، صيدلية، دفتر ديون، أو نقطة شحن — واجهة مخصّصة لكل عمل.",
    },
    {
      title: "بيع سريع بالباركود",
      body: "امسح عدة أصناف متتالية بالكاميرا وأصدر الفاتورة في ثوانٍ معدودة.",
    },
    {
      title: "لا تتردد في التجربة",
      body: "فعّل التجربة المجانية الآن واستكشف جميع الميزات بدون أي التزام.",
    },
    {
      title: "تقارير احترافية بضغطة زر",
      body: "احصل على تقارير مبيعات ومصاريف وأرباح جاهزة بصيغة Excel من جوالك مباشرة.",
    },
  ];
}

type CapNotifyPlugin = {
  notifyNow?: (opts: { title: string; body: string; id?: number }) => Promise<void>;
  scheduleReminders?: (opts: { messages: NotifyMessage[] }) => Promise<void>;
};

function getAndroidNotify(): CapNotifyPlugin | null {
  const cap = (window as unknown as { Capacitor?: { Plugins?: { CashierNotify?: CapNotifyPlugin } } }).Capacitor;
  return cap?.Plugins?.CashierNotify ?? null;
}

function getIosHandlers(): {
  cashierNotify?: { postMessage: (msg: unknown) => void };
  cashierNotifyNow?: { postMessage: (msg: unknown) => void };
} | null {
  const wk = (window as unknown as {
    webkit?: {
      messageHandlers?: {
        cashierNotify?: { postMessage: (msg: unknown) => void };
        cashierNotifyNow?: { postMessage: (msg: unknown) => void };
      };
    };
  }).webkit;
  return wk?.messageHandlers ?? null;
}

export function showDeviceNotification(title: string, body: string, id?: number): void {
  const ios = getIosHandlers();
  if (ios?.cashierNotifyNow) {
    try {
      ios.cashierNotifyNow.postMessage({ title, body, id: id ? String(id) : undefined });
      return;
    } catch {
      // ignore
    }
  }
  const android = getAndroidNotify();
  if (android?.notifyNow) {
    void android.notifyNow({ title, body, id: id ?? Math.floor(Date.now() % 100000) }).catch(() => {});
    return;
  }
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      new Notification(title, { body });
    } catch {
      // ignore
    }
  }
}

export function scheduleDeviceReminders(messages: NotifyMessage[], legacyPayload: {
  loggedIn: boolean;
  shopName: string;
  salesText: string;
  invoicesCount: number;
  debtText: string;
}): void {
  const ios = getIosHandlers();
  if (ios?.cashierNotify) {
    try {
      ios.cashierNotify.postMessage({ ...legacyPayload, messages });
    } catch {
      // ignore
    }
  }
  const android = getAndroidNotify();
  if (android?.scheduleReminders) {
    void android.scheduleReminders({ messages }).catch(() => {});
  }
}
