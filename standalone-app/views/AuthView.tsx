import React, { useState } from "react";
import { BUSINESS_OPTIONS, type BusinessType, type LocalAccount, type LocalDB, type MobileSnapshot } from "../types";
import { API_BASE, mergeSnapshotIntoDB, newId } from "../store";

type AuthSuccessPayload = {
  token: string;
  deviceId: string;
  account: LocalAccount;
  snapshot: MobileSnapshot;
};

export function AuthView({
  db,
  onAuthSuccess,
  notice,
}: {
  db: LocalDB;
  onAuthSuccess: (nextDb: LocalDB) => void;
  notice?: string | null;
}) {
  const [mode, setMode] = useState<"LOGIN" | "TRIAL">("LOGIN");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [trialShopName, setTrialShopName] = useState("");
  const [trialBusiness, setTrialBusiness] = useState<BusinessType>("SHOP");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ensureDeviceId = () => db.deviceId || `mob-${newId()}`;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError("أدخل اسم المستخدم وكلمة المرور");
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("تسجيل الدخول لأول مرة يتطلب اتصالاً بالإنترنت لتفعيل الحساب على جهازك.");
      return;
    }
    setLoading(true);
    try {
      const deviceId = ensureDeviceId();
      const res = await fetch(`${API_BASE}/api/mobile/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
          deviceId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<AuthSuccessPayload> & { error?: string };
      if (!res.ok || !data.token || !data.account || !data.snapshot) {
        setError(data.error || "تعذر تسجيل الدخول. تأكد من البيانات أو تواصل مع الإدارة.");
        return;
      }
      const nextDb = mergeSnapshotIntoDB(db, data.account, data.snapshot, {
        authToken: data.token,
        deviceId: data.deviceId || deviceId,
      });
      onAuthSuccess(nextDb);
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  const handleStartTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("تفعيل الشهر المجاني يتطلب اتصالاً بالإنترنت لمرة واحدة فقط، وبعدها يعمل التطبيق بدون نت.");
      return;
    }
    setLoading(true);
    try {
      const deviceId = ensureDeviceId();
      const res = await fetch(`${API_BASE}/api/mobile/trial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessType: trialBusiness,
          shopName: trialShopName.trim() || undefined,
          deviceId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<AuthSuccessPayload> & { error?: string };
      if (!res.ok || !data.token || !data.account || !data.snapshot) {
        setError(data.error || "تعذر بدء التجربة المجانية.");
        return;
      }
      const nextDb = mergeSnapshotIntoDB(db, data.account, data.snapshot, {
        authToken: data.token,
        deviceId: data.deviceId || deviceId,
      });
      onAuthSuccess(nextDb);
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 dark:from-zinc-950 dark:via-zinc-900 dark:to-zinc-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto w-20 h-20 rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-700 shadow-lg flex items-center justify-center text-white text-3xl font-black">
            كاشير
          </div>
          <h1 className="text-2xl font-black text-zinc-900 dark:text-white">كاشير · نظام نقاط البيع</h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            سجّل الدخول بحسابك الصادر من الإدارة أو جرّب النظام مجاناً لمدة شهر
          </p>
        </div>

        {notice && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 px-4 py-3 text-xs font-bold text-amber-800 dark:text-amber-300 text-center">
            {notice}
          </div>
        )}

        <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => {
                setMode("LOGIN");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-sm font-black transition ${
                mode === "LOGIN"
                  ? "bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-400 shadow-sm"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("TRIAL");
                setError(null);
              }}
              className={`py-2.5 rounded-xl text-sm font-black transition ${
                mode === "TRIAL"
                  ? "bg-gradient-to-l from-amber-500 to-orange-500 text-white shadow-sm"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              شهر مجاني
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {mode === "LOGIN" ? (
            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">اسم المستخدم</label>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="أدخل اسم المستخدم الصادر من المدير"
                  autoComplete="username"
                  className="w-full px-3.5 py-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">كلمة المرور</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full px-3.5 py-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-black text-base shadow-lg shadow-emerald-600/20"
              >
                {loading ? "جاري التحقق..." : "دخول إلى حسابي"}
              </button>

              <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
                بعد تسجيل الدخول، يعمل التطبيق بكامل ميزاته حتى عند انقطاع الإنترنت.
              </p>
            </form>
          ) : (
            <form onSubmit={handleStartTrial} className="space-y-3">
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 px-3 py-2.5 text-xs text-amber-800 dark:text-amber-300 font-bold">
                تجربة مجانية كاملة لمدة 30 يوماً (مرة واحدة لكل شبكة/جهاز).
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">اسم المحل (اختياري)</label>
                <input
                  value={trialShopName}
                  onChange={(e) => setTrialShopName(e.target.value)}
                  placeholder="مثال: سوبرماركت البركة"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-sm outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300 mb-1">اختر نوع الخدمة</label>
                <div className="grid grid-cols-2 gap-2">
                  {BUSINESS_OPTIONS.map((b) => (
                    <button
                      key={b.value}
                      type="button"
                      onClick={() => setTrialBusiness(b.value)}
                      className={`p-2.5 rounded-xl border text-right transition ${
                        trialBusiness === b.value
                          ? "border-amber-500 bg-amber-50 dark:bg-amber-950/40"
                          : "border-zinc-200 dark:border-zinc-800"
                      }`}
                    >
                      <div className="text-xs font-black text-zinc-900 dark:text-white">{b.label}</div>
                      <div className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-1">{b.description}</div>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-l from-amber-500 to-orange-500 hover:opacity-95 disabled:opacity-60 text-white font-black text-base shadow-lg"
              >
                {loading ? "جاري تفعيل الشهر المجاني..." : "ابدأ الشهر المجاني الآن"}
              </button>
            </form>
          )}
        </div>

        <a
          href="https://wa.me/972597487181?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D9%8B%D8%8C%20%D8%A3%D8%B1%D9%8A%D8%AF%20%D8%B4%D8%B1%D8%A7%D8%A1%20%D8%AD%D8%B3%D8%A7%D8%A8%20%D9%84%D8%AA%D8%B7%D8%A8%D9%8A%D9%82%20%D9%83%D8%A7%D8%B4%D9%8A%D8%B1"
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-black"
        >
          <span>للاشتراك وشراء حساب دائم · تواصل واتساب (+972 59 748 7181)</span>
        </a>
      </div>
    </div>
  );
}
