import React, { useState } from "react";
import type { LocalAccount } from "../types";
import { API_BASE } from "../store";

const PLANS = [
  { id: "BASIC" as const, name: "الباقة الأساسية", desc: "محل واحد · جهاز واحد", monthly: 50, yearly: 480 },
  { id: "PRO" as const, name: "الباقة المتقدمة", desc: "أكثر من جهاز/كاشير + تقارير وصلاحيات", monthly: 90, yearly: 864 },
];

const CHANNELS = [
  { id: "PALPAY" as const, label: "PalPay محفظتي" },
  { id: "JAWWAL_PAY" as const, label: "Jawwal Pay" },
  { id: "BANK_TRANSFER" as const, label: "حساب بنكي" },
  { id: "IBURAQ" as const, label: "iBuraq" },
];

export function SubscriptionModal({
  authToken,
  onClose,
  onActivated,
}: {
  authToken: string;
  onClose: () => void;
  onActivated: (updatedAccount: LocalAccount) => void;
}) {
  const [tab, setTab] = useState<"CODE" | "RECEIPT">("CODE");
  const [code, setCode] = useState("");
  const [plan, setPlan] = useState<"BASIC" | "PRO">("BASIC");
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [method, setMethod] = useState<"PALPAY" | "JAWWAL_PAY" | "BANK_TRANSFER" | "IBURAQ">("PALPAY");
  const [receiptUrl, setReceiptUrl] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleActivateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!code.trim()) {
      setMsg({ type: "err", text: "أدخل كود التفعيل" });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mobile/subscription/activate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ code: code.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { account?: LocalAccount; error?: string };
      if (!res.ok || !data.account) {
        setMsg({ type: "err", text: data.error || "تعذر تفعيل الكود" });
        return;
      }
      onActivated(data.account);
      setMsg({ type: "ok", text: "تم تفعيل اشتراكك بنجاح!" });
    } catch {
      setMsg({ type: "err", text: "تفعيل الكود يتطلب اتصالاً بالإنترنت." });
    } finally {
      setLoading(false);
    }
  };

  const handlePickReceipt = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setReceiptUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!receiptUrl) {
      setMsg({ type: "err", text: "أرفق صورة إيصال التحويل أولاً" });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mobile/subscription/receipt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({
          plan,
          billingCycle: cycle,
          paymentMethod: method,
          receiptImageUrl: receiptUrl,
          note: note.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setMsg({ type: "err", text: data.error || "تعذر إرسال الإيصال" });
        return;
      }
      setMsg({ type: "ok", text: "تم إرسال إيصال التحويل بنجاح! سيتم تفعيل حسابك من لوحة الإدارة فور المراجعة." });
      setReceiptUrl("");
      setNote("");
    } catch {
      setMsg({ type: "err", text: "إرسال الإيصال يتطلب اتصالاً بالإنترنت." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        background: "rgba(0,0,0,0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div className="ck-card ck-stack" style={{ width: "100%", maxWidth: 440, maxHeight: "90dvh", overflowY: "auto", padding: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <b style={{ fontSize: 16 }}>الاشتراك والتجديد</b>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 0, background: "transparent", fontSize: 22, fontWeight: 900, color: "var(--ck-text-muted)", cursor: "pointer" }}
          >
            ×
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, padding: 4, borderRadius: 12, background: "var(--ck-bg)" }}>
          <button
            type="button"
            onClick={() => { setTab("CODE"); setMsg(null); }}
            style={{
              padding: "9px 8px",
              borderRadius: 10,
              border: 0,
              fontWeight: 800,
              fontSize: 12,
              background: tab === "CODE" ? "var(--ck-surface)" : "transparent",
              color: tab === "CODE" ? "var(--ck-emerald-700)" : "var(--ck-text-muted)",
            }}
          >
            كود تفعيل (فوري)
          </button>
          <button
            type="button"
            onClick={() => { setTab("RECEIPT"); setMsg(null); }}
            style={{
              padding: "9px 8px",
              borderRadius: 10,
              border: 0,
              fontWeight: 800,
              fontSize: 12,
              background: tab === "RECEIPT" ? "var(--ck-surface)" : "transparent",
              color: tab === "RECEIPT" ? "var(--ck-emerald-700)" : "var(--ck-text-muted)",
            }}
          >
            تحويل إلكتروني وإيصال
          </button>
        </div>

        {msg && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 12,
              fontSize: 12,
              fontWeight: 800,
              background: msg.type === "ok" ? "var(--ck-success-bg)" : "var(--ck-danger-bg)",
              color: msg.type === "ok" ? "var(--ck-success)" : "var(--ck-danger)",
            }}
          >
            {msg.text}
          </div>
        )}

        {tab === "CODE" ? (
          <form onSubmit={handleActivateCode} className="ck-stack ck-stack-sm">
            <label className="ck-label">أدخل كود التفعيل الذي اشتريته</label>
            <input
              className="ck-input"
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="CASH-XXXX-XXXX"
              style={{ textAlign: "center", fontWeight: 900, letterSpacing: 1 }}
            />
            <button type="submit" disabled={loading} className="ck-btn ck-btn--primary" style={{ width: "100%" }}>
              {loading ? "جاري التفعيل..." : "تفعيل الاشتراك فوراً"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmitReceipt} className="ck-stack ck-stack-sm">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                onClick={() => setCycle("MONTHLY")}
                style={{
                  padding: 8,
                  borderRadius: 12,
                  border: cycle === "MONTHLY" ? "2px solid var(--ck-emerald-700)" : "1px solid var(--ck-border)",
                  background: "var(--ck-surface)",
                  fontWeight: 800,
                  fontSize: 12,
                }}
              >
                اشتراك شهري
              </button>
              <button
                type="button"
                onClick={() => setCycle("YEARLY")}
                style={{
                  padding: 8,
                  borderRadius: 12,
                  border: cycle === "YEARLY" ? "2px solid var(--ck-emerald-700)" : "1px solid var(--ck-border)",
                  background: "var(--ck-surface)",
                  fontWeight: 800,
                  fontSize: 12,
                }}
              >
                اشتراك سنوي (خصم 20%)
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {PLANS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlan(p.id)}
                  style={{
                    padding: 10,
                    borderRadius: 14,
                    textAlign: "right",
                    border: plan === p.id ? "2px solid var(--ck-emerald-700)" : "1px solid var(--ck-border)",
                    background: plan === p.id ? "var(--ck-emerald-50)" : "var(--ck-surface)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 900 }}>{p.name}</div>
                  <div style={{ fontSize: 10, color: "var(--ck-text-muted)" }}>{p.desc}</div>
                  <div style={{ fontSize: 13, fontWeight: 900, color: "var(--ck-emerald-700)", marginTop: 4 }}>
                    ₪{cycle === "YEARLY" ? p.yearly : p.monthly}
                  </div>
                </button>
              ))}
            </div>

            <label className="ck-label">طريقة التحويل</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setMethod(ch.id)}
                  style={{
                    padding: 8,
                    borderRadius: 10,
                    fontSize: 11,
                    fontWeight: 800,
                    border: method === ch.id ? "2px solid var(--ck-emerald-700)" : "1px solid var(--ck-border)",
                    background: method === ch.id ? "var(--ck-emerald-50)" : "var(--ck-surface)",
                  }}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <label className="ck-label">صورة إيصال التحويل</label>
            <input type="file" accept="image/*" onChange={handlePickReceipt} style={{ fontSize: 12 }} />
            <input
              className="ck-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة أو رقم المرسل (اختياري)"
            />
            <button type="submit" disabled={loading} className="ck-btn ck-btn--primary" style={{ width: "100%" }}>
              {loading ? "جاري الإرسال..." : "إرسال الإيصال للتفعيل"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
