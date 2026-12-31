import React, { useState } from "react";
import { Device } from "@capacitor/device";
import { BUSINESS_OPTIONS, type BusinessType, type LocalAccount, type LocalDB, type MobileSnapshot } from "../types";
import { API_BASE, mergeSnapshotIntoDB, newId } from "../store";
import { WhatsAppSupportCard } from "../components/SharedUI";
import { SubscriptionModal } from "./SubscriptionModal";
import { checkMarketerOffline, forgetMarketerOffline, rememberMarketerOffline } from "../marketerOffline";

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
  const [showPlans, setShowPlans] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [successShop, setSuccessShop] = useState<string | null>(null);

  const triggerSuccessTransition = (nextDb: LocalDB, shopName: string) => {
    setSuccessShop(shopName);
    window.setTimeout(() => {
      onAuthSuccess(nextDb);
    }, 1150);
  };

  const ensureDeviceId = () => {
    const key = "cashier_device_id_v1";
    try {
      const stored = window.localStorage.getItem(key);
      if (stored && stored.trim().length >= 6) return stored.trim();
      const next = db.deviceId || `mob-${newId()}`;
      window.localStorage.setItem(key, next);
      return next;
    } catch {
      return db.deviceId || `mob-${newId()}`;
    }
  };

  // The phone's own id: Android ID on Android, a Keychain id set by the iPhone app on iOS.
  // It stays the same after clearing data or reinstalling, so one phone gets one free month.
  const getHardwareId = async (): Promise<string | undefined> => {
    const iosId = (window as unknown as { __cashierHardwareId?: string }).__cashierHardwareId;
    if (typeof iosId === "string" && iosId.trim().length >= 6) {
      return `ios-${iosId.trim()}`.slice(0, 80);
    }
    try {
      const { identifier } = await Device.getId();
      const id = (identifier || "").trim();
      return id.length >= 6 ? `hw-${id}`.slice(0, 80) : undefined;
    } catch {
      return undefined;
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError("أدخل اسم المستخدم وكلمة المرور");
      return;
    }
    // A field marketer can open the demo again with no internet, with the password of the last online sign-in
    const tryMarketerOffline = async (): Promise<boolean> => {
      const saved = await checkMarketerOffline(username, password);
      const acc = saved ? db.accounts.find((a) => a.id === saved.accountId && a.isMarketer) : undefined;
      if (!saved || !acc) return false;
      triggerSuccessTransition({ ...db, activeAccountId: acc.id, authToken: saved.token }, acc.shopName);
      return true;
    };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setLoading(true);
      const opened = await tryMarketerOffline();
      setLoading(false);
      if (!opened) setError("تسجيل الدخول لأول مرة يتطلب اتصالاً بالإنترنت لتفعيل الحساب على جهازك.");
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
        // The server refused a password this phone knew: the marketer was stopped or changed it
        if ((res.status === 401 || res.status === 403) && (await checkMarketerOffline(username, password))) {
          forgetMarketerOffline();
        }
        setError(data.error || "تعذر تسجيل الدخول. تأكد من البيانات أو تواصل مع الإدارة.");
        return;
      }
      const nextDb = mergeSnapshotIntoDB(db, data.account, data.snapshot, {
        authToken: data.token,
        deviceId: data.deviceId || deviceId,
      });
      if (data.account.isMarketer) {
        await rememberMarketerOffline(username, password, data.account.id, data.token);
      } else {
        forgetMarketerOffline();
      }
      triggerSuccessTransition(nextDb, data.account.shopName);
    } catch {
      // No answer from the server (weak or no signal): the marketer's demo still opens
      if (await tryMarketerOffline()) return;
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
      const hardwareId = await getHardwareId();
      const res = await fetch(`${API_BASE}/api/mobile/trial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessType: trialBusiness,
          shopName: trialShopName.trim() || undefined,
          deviceId,
          hardwareId,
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
      triggerSuccessTransition(nextDb, data.account.shopName);
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  };

  if (successShop !== null) {
    return (
      <div
        style={{
          minHeight: "100dvh",
          background: "var(--ck-bg)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          textAlign: "center",
          animation: "ckFadeIn 280ms ease forwards",
        }}
      >
        <style>{`
          @keyframes ckFadeIn {
            from { opacity: 0; transform: scale(0.94); }
            to { opacity: 1; transform: scale(1); }
          }
          @keyframes ckPopCircle {
            0% { transform: scale(0.5); opacity: 0; }
            70% { transform: scale(1.08); opacity: 1; }
            100% { transform: scale(1); opacity: 1; }
          }
          @keyframes ckDrawCheck {
            from { stroke-dashoffset: 48; }
            to { stroke-dashoffset: 0; }
          }
        `}</style>
        <div
          style={{
            width: 96,
            height: 96,
            borderRadius: 999,
            background: "linear-gradient(135deg, #10b981, #059669)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 16px 36px rgba(16, 185, 129, 0.35)",
            animation: "ckPopCircle 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards",
          }}
        >
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path
              d="M5 13l4 4L19 7"
              style={{
                strokeDasharray: 48,
                strokeDashoffset: 48,
                animation: "ckDrawCheck 420ms 180ms ease forwards",
              }}
            />
          </svg>
        </div>
        <h2 style={{ margin: "20px 0 6px", fontSize: 22, fontWeight: 900, color: "#059669" }}>
          تم تسجيل الدخول بنجاح
        </h2>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "var(--ck-text-muted)" }}>
          جاري فتح حساب {successShop}...
        </p>
      </div>
    );
  }

  return (
    <div
      className="ck-auth"
      style={{
        minHeight: "100dvh",
        background: "var(--ck-bg)",
        paddingInline: 16,
        paddingBlockStart: "calc(var(--ck-safe-top) + 20px)",
        paddingBlockEnd: "calc(var(--ck-safe-bottom) + 20px)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
      }}
    >
      <div className="ck-stack" style={{ width: "100%", maxWidth: 420, margin: "0 auto", gap: 14 }}>
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <div className="ck-auth__logo">
            <img src="./logo.png" alt="كاشير" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "var(--ck-text)" }}>كاشير</h1>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ck-text-muted)", lineHeight: 1.5 }}>
              سجّل الدخول بحسابك الصادر من الإدارة أو جرّب النظام مجاناً لمدة شهر
            </p>
          </div>
        </div>

        {notice && <div className="ck-auth__note">{notice}</div>}

        <div className="ck-card" style={{ padding: 18, borderRadius: 22 }}>
          <div className={`ck-auth__tabs ${mode === "TRIAL" ? "is-second" : ""}`}>
            <span className="ck-auth__pill" aria-hidden="true" />
            {([["LOGIN", "تسجيل الدخول"], ["TRIAL", "شهر مجاني"]] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={mode === id}
                onClick={() => {
                  setMode(id);
                  setError(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {error && <div role="alert" className="ck-auth__error">{error}</div>}

          {mode === "LOGIN" ? (
            <form onSubmit={handleLogin} className="ck-stack" style={{ gap: 12 }}>
              <div>
                <label className="ck-label" style={{ display: "block", marginBottom: 6 }}>
                  اسم المستخدم
                </label>
                <input
                  className="ck-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="أدخل اسم المستخدم الصادر من المدير"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              </div>

              <div>
                <label className="ck-label" style={{ display: "block", marginBottom: 6 }}>
                  كلمة المرور
                </label>
                <div className="ck-auth__password">
                  <input
                    className="ck-input"
                    type={showPassword ? "text" : "password"}
                    dir="ltr"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    aria-pressed={showPassword}
                  >
                    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                      <circle cx="12" cy="12" r="3" />
                      {showPassword && <path d="M4 20L20 4" />}
                    </svg>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="ck-btn ck-btn--primary"
                style={{ width: "100%", padding: "13px 16px", fontSize: 15, fontWeight: 900 }}
              >
                {loading ? "جاري التحقق..." : "دخول إلى حسابي"}
              </button>

              <p style={{ margin: 0, textAlign: "center", fontSize: 11, color: "var(--ck-text-muted)" }}>
                بعد تسجيل الدخول، يعمل التطبيق بكامل ميزاته حتى عند انقطاع الإنترنت.
              </p>
            </form>
          ) : (
            <form onSubmit={handleStartTrial} className="ck-stack" style={{ gap: 12 }}>
              <div className="ck-auth__note">
                تجربة مجانية كاملة لمدة 30 يوماً (مرة واحدة لكل جهاز).
              </div>

              <div>
                <label className="ck-label" style={{ display: "block", marginBottom: 6 }}>
                  اسم المحل (اختياري)
                </label>
                <input
                  className="ck-input"
                  value={trialShopName}
                  onChange={(e) => setTrialShopName(e.target.value)}
                  placeholder="مثال: سوبرماركت البركة"
                  style={{ width: "100%", boxSizing: "border-box" }}
                />
              </div>

              <div>
                <label className="ck-label" style={{ display: "block", marginBottom: 6 }}>
                  اختر نوع الخدمة
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {BUSINESS_OPTIONS.map((b) => {
                    const selected = trialBusiness === b.value;
                    return (
                      <button
                        key={b.value}
                        type="button"
                        onClick={() => setTrialBusiness(b.value)}
                        style={{
                          padding: "10px 10px",
                          borderRadius: 14,
                          textAlign: "right",
                          cursor: "pointer",
                          border: selected ? "2px solid #f59e0b" : "1px solid var(--ck-border)",
                          background: selected ? "rgba(245, 158, 11, 0.1)" : "var(--ck-surface)",
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 900, color: "var(--ck-text)" }}>{b.label}</div>
                        <div style={{ fontSize: 10, color: "var(--ck-text-muted)", marginTop: 2 }}>{b.shortLabel}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                style={{
                  width: "100%",
                  padding: "13px 16px",
                  borderRadius: 14,
                  border: 0,
                  background: "linear-gradient(90deg, #f59e0b, #ea580c)",
                  color: "#fff",
                  fontSize: 15,
                  fontWeight: 900,
                  cursor: "pointer",
                  boxShadow: "0 8px 18px rgba(234, 88, 12, 0.25)",
                }}
              >
                {loading ? "جاري تفعيل الشهر المجاني..." : "ابدأ الشهر المجاني الآن"}
              </button>
            </form>
          )}
        </div>

        <div className="ck-card ck-auth__help">
          <button type="button" onClick={() => setShowPlans(true)} className="ck-help-row ck-help-row--plans">
            <b>الاشتراكات والباقات (تبدأ من ₪149 شهرياً)</b>
            <span aria-hidden="true">‹</span>
          </button>
          <WhatsAppSupportCard asRow />
        </div>
      </div>

      {showPlans && (
        <SubscriptionModal
          title="الاشتراكات والباقات"
          onClose={() => setShowPlans(false)}
        />
      )}
    </div>
  );
}
