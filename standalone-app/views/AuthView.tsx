import React, { useState } from "react";
import { BUSINESS_OPTIONS, type BusinessType, type LocalAccount, type LocalDB, type MobileSnapshot } from "../types";
import { API_BASE, mergeSnapshotIntoDB, newId } from "../store";
import { WhatsAppSupportCard } from "../components/SharedUI";
import { SubscriptionModal } from "./SubscriptionModal";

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
  const [successShop, setSuccessShop] = useState<string | null>(null);

  const triggerSuccessTransition = (nextDb: LocalDB, shopName: string) => {
    setSuccessShop(shopName);
    window.setTimeout(() => {
      onAuthSuccess(nextDb);
    }, 1150);
  };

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
      triggerSuccessTransition(nextDb, data.account.shopName);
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
      style={{
        minHeight: "100dvh",
        background: "var(--ck-bg)",
        paddingInline: 16,
        paddingBlockStart: "calc(var(--ck-safe-top) + 28px)",
        paddingBlockEnd: "calc(var(--ck-safe-bottom) + 28px)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
      }}
    >
      <div className="ck-stack" style={{ width: "100%", maxWidth: 420, margin: "0 auto", gap: 14 }}>
        <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 78,
              height: 78,
              borderRadius: 22,
              overflow: "hidden",
              boxShadow: "0 12px 28px rgba(4, 120, 87, 0.22)",
              border: "2px solid var(--ck-border)",
              background: "var(--ck-surface)",
            }}
          >
            <img src="./logo.png" alt="كاشير" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "var(--ck-text)" }}>كاشير</h1>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ck-text-muted)", lineHeight: 1.5 }}>
              سجّل الدخول بحسابك الصادر من الإدارة أو جرّب النظام مجاناً لمدة شهر
            </p>
          </div>
        </div>

        {notice && (
          <div
            style={{
              borderRadius: 16,
              padding: "12px 14px",
              background: "rgba(245, 158, 11, 0.14)",
              border: "1px solid rgba(245, 158, 11, 0.45)",
              color: "#b45309",
              fontSize: 12,
              fontWeight: 800,
              textAlign: "center",
            }}
          >
            {notice}
          </div>
        )}

        <div className="ck-card" style={{ padding: 18, borderRadius: 22 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 6,
              padding: 4,
              borderRadius: 14,
              background: "var(--ck-bg)",
              border: "1px solid var(--ck-border)",
              marginBottom: 14,
            }}
          >
            <button
              type="button"
              onClick={() => {
                setMode("LOGIN");
                setError(null);
              }}
              style={{
                padding: "10px 8px",
                borderRadius: 10,
                border: 0,
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
                background: mode === "LOGIN" ? "var(--ck-surface)" : "transparent",
                color: mode === "LOGIN" ? "var(--ck-emerald-700)" : "var(--ck-text-muted)",
                boxShadow: mode === "LOGIN" ? "0 2px 8px rgba(0,0,0,0.06)" : "none",
              }}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("TRIAL");
                setError(null);
              }}
              style={{
                padding: "10px 8px",
                borderRadius: 10,
                border: 0,
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
                background: mode === "TRIAL" ? "linear-gradient(90deg, #f59e0b, #ea580c)" : "transparent",
                color: mode === "TRIAL" ? "#fff" : "var(--ck-text-muted)",
                boxShadow: mode === "TRIAL" ? "0 4px 12px rgba(234, 88, 12, 0.25)" : "none",
              }}
            >
              شهر مجاني
            </button>
          </div>

          {error && (
            <div
              style={{
                borderRadius: 12,
                padding: "10px 12px",
                marginBottom: 12,
                background: "rgba(225, 29, 72, 0.1)",
                border: "1px solid rgba(225, 29, 72, 0.3)",
                color: "#be123c",
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {error}
            </div>
          )}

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
                  style={{ width: "100%", boxSizing: "border-box" }}
                />
              </div>

              <div>
                <label className="ck-label" style={{ display: "block", marginBottom: 6 }}>
                  كلمة المرور
                </label>
                <input
                  className="ck-input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  style={{ width: "100%", boxSizing: "border-box" }}
                />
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
              <div
                style={{
                  borderRadius: 12,
                  padding: "10px 12px",
                  background: "rgba(245, 158, 11, 0.12)",
                  border: "1px solid rgba(245, 158, 11, 0.35)",
                  color: "#b45309",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                تجربة مجانية كاملة لمدة 30 يوماً (مرة واحدة لكل شبكة/جهاز).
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

        <button
          type="button"
          onClick={() => setShowPlans(true)}
          className="ck-card ck-card--interactive"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
            textAlign: "start",
            fontWeight: 900,
            background: "var(--ck-emerald-50)",
            borderColor: "var(--ck-emerald-600)",
            color: "var(--ck-emerald-900)",
          }}
        >
          <span>الاشتراكات والباقات (تبدأ من ₪149 شهرياً)</span>
          <span>‹</span>
        </button>

        <WhatsAppSupportCard />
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
