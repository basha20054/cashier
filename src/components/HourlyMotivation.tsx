"use client";
import { useEffect, useState } from "react";

const LAST_NOTIFY_KEY = "ck_hourly_notify_at";
const DISMISS_PROMPT_KEY = "ck_notify_prompt_dismissed";
const ONE_HOUR_MS = 60 * 60 * 1000;

const MOTIVATIONAL_MESSAGES = [
  {
    title: "لا تتردد! شهرك المجاني بانتظارك ✨",
    body: "ادخل الآن وجرّب نظام كاشير لمحلك أو مطعمك أو دفتر ديونك بضغطة زر — يعمل حتى بدون إنترنت!",
  },
  {
    title: "إدارة محلك أصبحت أسهل مع كاشير 🚀",
    body: "فواتير سريعة، دفتر ديون منظم، ودفع إلكتروني متكامل. جرّب النظام الآن مجاناً!",
  },
  {
    title: "وقتك من ذهب.. نظّم حساباتك الآن 💡",
    body: "افتح التطبيق الآن وتابع مبيعاتك وأرباحك لحظة بلحظة بدون تعقيد وبدون الحاجة للإنترنت.",
  },
  {
    title: "فرصتك لتجربة كاشير مجاناً لمدة 14 يوماً 🎁",
    body: "لا تؤجل نجاح تجارتك! ادخل واكتشف واجهة خدمتك الخاصة في ثوانٍ معدودة.",
  },
] as const;

async function dispatchHourlyNotification() {
  const idx = Math.floor(Date.now() / ONE_HOUR_MS) % MOTIVATIONAL_MESSAGES.length;
  const msg = MOTIVATIONAL_MESSAGES[idx];
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg.active) {
        reg.active.postMessage({ type: "SHOW_MOTIVATION", title: msg.title, body: msg.body });
        return;
      }
      if (typeof reg.showNotification === "function") {
        await reg.showNotification(msg.title, {
          body: msg.body,
          icon: "/logo.png?v=4",
          badge: "/logo.png?v=4",
          tag: "cashier-hourly-motivation",
        });
        return;
      }
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(msg.title, { body: msg.body, icon: "/logo.png?v=4" });
    }
  } catch {
    // ignore browser notification restrictions
  }
}

export default function HourlyMotivation() {
  const [showAsk, setShowAsk] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    if (typeof Notification === "undefined") return;

    if (Notification.permission === "default") {
      try {
        if (localStorage.getItem(DISMISS_PROMPT_KEY) !== "1") {
          Promise.resolve().then(() => setShowAsk(true));
        }
      } catch {
        // ignore
      }
    }

    const checkAndNotify = () => {
      if (Notification.permission !== "granted") return;
      const now = Date.now();
      let last = 0;
      try {
        last = Number(localStorage.getItem(LAST_NOTIFY_KEY) || "0");
      } catch {
        last = 0;
      }
      if (!last || now - last >= ONE_HOUR_MS) {
        try {
          localStorage.setItem(LAST_NOTIFY_KEY, String(now));
        } catch {
          // ignore
        }
        dispatchHourlyNotification();
      }
    };

    checkAndNotify();
    const timer = setInterval(checkAndNotify, 60_000);
    return () => clearInterval(timer);
  }, []);

  const enableNotifications = async () => {
    setShowAsk(false);
    try {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        localStorage.setItem(LAST_NOTIFY_KEY, String(Date.now()));
        await dispatchHourlyNotification();
      }
    } catch {
      // ignore
    }
  };

  const dismissPrompt = () => {
    setShowAsk(false);
    try {
      localStorage.setItem(DISMISS_PROMPT_KEY, "1");
    } catch {
      // ignore
    }
  };

  if (!showAsk) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-2xl border border-[#a9e5d7] bg-white p-3 shadow-lg dark:border-[#1a434d] dark:bg-[#0c282f] print:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <b className="block text-xs text-[#0b2a2e] dark:text-[#eefaf7]">تفعيل تذكيرات كاشير كل ساعة</b>
          <span className="text-[11px] text-[#547276] dark:text-[#8cb6ba]">
            تعمل حتى بدون إنترنت لتذكيرك بتجربة النظام
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={enableNotifications}
            className="min-h-9 rounded-xl bg-[#0b888f] px-3 text-xs font-bold text-white"
          >
            تفعيل
          </button>
          <button
            type="button"
            onClick={dismissPrompt}
            className="min-h-9 rounded-xl border border-[#d7ece7] px-2.5 text-xs font-bold text-[#547276] dark:border-[#1a434d] dark:text-[#8cb6ba]"
          >
            لاحقاً
          </button>
        </div>
      </div>
    </div>
  );
}
