import React, { useState } from "react";
import { BUSINESS_OPTIONS, type BusinessType, type CurrencyCode, type LocalAccount } from "../types";
import { WhatsAppSupportCard } from "../components/SharedUI";

export default function AuthView({
  accounts,
  onSelectAccount,
  onCreateAccount,
}: {
  accounts: LocalAccount[];
  onSelectAccount: (account: LocalAccount) => void;
  onCreateAccount: (input: {
    shopName: string;
    ownerName: string;
    businessType: BusinessType;
    currency: CurrencyCode;
    pin?: string;
  }) => void;
}) {
  const [creating, setCreating] = useState(accounts.length === 0);
  const [shopName, setShopName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [businessType, setBusinessType] = useState<BusinessType>("SHOP");
  const [currency, setCurrency] = useState<CurrencyCode>("ILS");
  const [pin, setPin] = useState("");
  const [pinPromptAccount, setPinPromptAccount] = useState<LocalAccount | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [err, setErr] = useState("");

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (shopName.trim().length < 2) {
      setErr("أدخل اسم المحل أو النشاط");
      return;
    }
    onCreateAccount({
      shopName: shopName.trim(),
      ownerName: ownerName.trim() || "صاحب الحساب",
      businessType,
      currency,
      pin: pin.trim() || undefined,
    });
  };

  const handleOpenAccount = (acc: LocalAccount) => {
    setErr("");
    if (acc.pin) {
      setPinPromptAccount(acc);
      setPinInput("");
    } else {
      onSelectAccount(acc);
    }
  };

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPromptAccount) return;
    if (pinInput.trim() !== pinPromptAccount.pin) {
      setErr("رمز الدخول غير صحيح");
      return;
    }
    onSelectAccount(pinPromptAccount);
  };

  return (
    <main
      className="ck-container"
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 16,
        paddingBlock: "calc(var(--ck-safe-top) + 20px) calc(var(--ck-safe-bottom) + 20px)",
      }}
    >
      <div style={{ textAlign: "center" }}>
        <div
          style={{
            width: 88,
            height: 88,
            margin: "0 auto 10px",
            borderRadius: 24,
            overflow: "hidden",
            boxShadow: "0 10px 26px rgba(4, 194, 151, 0.28)",
          }}
        >
          <img src="./logo.png" alt="كاشير" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>كاشير</h1>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--ck-text-muted)" }}>
          تطبيق محلي مستقل يعمل بدون إنترنت 100%
        </p>
      </div>

      {err && (
        <div
          style={{
            padding: 12,
            borderRadius: 12,
            background: "var(--ck-danger-bg)",
            color: "var(--ck-danger)",
            fontSize: 13,
            fontWeight: 700,
            textAlign: "center",
          }}
        >
          {err}
        </div>
      )}

      {pinPromptAccount ? (
        <form onSubmit={handleVerifyPin} className="ck-card ck-stack">
          <div style={{ fontWeight: 800, fontSize: 15 }}>دخول إلى: {pinPromptAccount.shopName}</div>
          <input
            type="password"
            inputMode="numeric"
            dir="ltr"
            autoFocus
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="أدخل رمز القفل (PIN)"
            style={{
              minHeight: 46,
              borderRadius: 12,
              border: "1px solid var(--ck-border)",
              padding: "0 12px",
              textAlign: "center",
            }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="submit"
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 12,
                border: 0,
                background: "var(--ck-emerald-700)",
                color: "#fff",
                fontWeight: 800,
              }}
            >
              دخول
            </button>
            <button
              type="button"
              onClick={() => setPinPromptAccount(null)}
              style={{
                flex: 1,
                minHeight: 44,
                borderRadius: 12,
                border: "1px solid var(--ck-border)",
                background: "var(--ck-surface)",
                fontWeight: 700,
              }}
            >
              رجوع
            </button>
          </div>
        </form>
      ) : !creating && accounts.length > 0 ? (
        <div className="ck-stack">
          <div style={{ fontWeight: 800, fontSize: 14 }}>اختر حسابك للدخول</div>
          {accounts.map((acc) => {
            const biz = BUSINESS_OPTIONS.find((b) => b.value === acc.businessType);
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => handleOpenAccount(acc)}
                className="ck-card ck-card--interactive"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  textAlign: "start",
                  width: "100%",
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{acc.shopName}</div>
                  <div style={{ fontSize: 12, color: "var(--ck-text-muted)" }}>
                    {biz?.label} · {acc.ownerName}
                  </div>
                </div>
                <span className="ck-badge ck-badge--info">{acc.pin ? "🔒 دخول" : "فتح ‹"}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setCreating(true)}
            style={{
              minHeight: 46,
              borderRadius: 14,
              border: "2px dashed var(--ck-emerald-600)",
              background: "var(--ck-emerald-50)",
              color: "var(--ck-emerald-900)",
              fontWeight: 800,
              fontSize: 14,
            }}
          >
            + إضافة حساب / نشاط جديد على الجهاز
          </button>
        </div>
      ) : (
        <form onSubmit={handleCreate} className="ck-card ck-stack">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <b style={{ fontSize: 15 }}>إنشاء حساب محلي جديد</b>
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={() => setCreating(false)}
                style={{ border: 0, background: "none", color: "var(--ck-emerald-700)", fontWeight: 700, fontSize: 12 }}
              >
                الحسابات المحفوظة
              </button>
            )}
          </div>

          <input
            required
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="اسم المحل أو النشاط (مثال: بقالة النور)"
            style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
          />
          <div style={{ display: "flex", gap: 8 }}>
            <input
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="اسمك (اختياري)"
              style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px" }}
            />
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              style={{ width: 96, minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 8px" }}
            >
              <option value="ILS">₪ شيكل</option>
              <option value="EUR">€ يورو</option>
            </select>
          </div>

          <input
            type="password"
            inputMode="numeric"
            dir="ltr"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="رمز قفل PIN (اختياري لحماية الحساب)"
            style={{ minHeight: 44, borderRadius: 12, border: "1px solid var(--ck-border)", padding: "0 12px", textAlign: "left" }}
          />

          <div style={{ fontSize: 12, fontWeight: 800, color: "var(--ck-text-muted)" }}>اختر نوع الخدمة:</div>
          <div className="ck-stack ck-stack-sm">
            {BUSINESS_OPTIONS.map((opt) => {
              const active = businessType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setBusinessType(opt.value)}
                  style={{
                    textAlign: "start",
                    padding: 10,
                    borderRadius: 14,
                    border: active ? "2px solid var(--ck-emerald-700)" : "1px solid var(--ck-border)",
                    background: active ? "var(--ck-emerald-50)" : "var(--ck-surface)",
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>{opt.label}</div>
                  <div style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>{opt.description}</div>
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            style={{
              minHeight: 48,
              borderRadius: 14,
              border: 0,
              background: "linear-gradient(270deg, var(--ck-emerald-600), var(--ck-emerald-700))",
              color: "#fff",
              fontWeight: 800,
              fontSize: 15,
            }}
          >
            بدء العمل على التطبيق
          </button>
        </form>
      )}

      <WhatsAppSupportCard />
    </main>
  );
}
