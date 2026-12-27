import React, { useState } from "react";
import type { LocalAccount } from "../types";
import { API_BASE } from "../store";
import { MANAGER_TRANSFER_ACCOUNTS, type TransferMethodId } from "../paymentConfig";
import { addTrackedReceipt } from "../appVersion";

const PLANS = [
  { id: "BASIC" as const, name: "الباقة الأساسية", desc: "محل واحد · جهاز واحد", monthly: 149, yearly: 799 },
  { id: "PRO" as const, name: "الباقة المتقدمة", desc: "أكثر من جهاز/كاشير + تقارير وصلاحيات", monthly: 199, yearly: 899 },
];

const CHANNELS = [
  { id: "PALPAY" as const, label: "PalPay محفظتي" },
  { id: "JAWWAL_PAY" as const, label: "Jawwal Pay" },
  { id: "BANK_TRANSFER" as const, label: "حساب بنكي" },
  { id: "IBURAQ" as const, label: "iBuraq" },
];

export function SubscriptionModal({
  authToken,
  account,
  title = "تجديد الاشتراك",
  onClose,
  onActivated,
}: {
  authToken?: string | null;
  account?: LocalAccount | null;
  title?: string;
  onClose: () => void;
  onActivated?: (updatedAccount: LocalAccount) => void;
}) {
  const isLoggedIn = Boolean(authToken && account);
  const [tab, setTab] = useState<"CODE" | "RECEIPT">(isLoggedIn ? "CODE" : "RECEIPT");
  const [code, setCode] = useState("");
  const [plan, setPlan] = useState<"BASIC" | "PRO">("BASIC");
  const [cycle, setCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [method, setMethod] = useState<TransferMethodId>("PALPAY");
  const [copied, setCopied] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState("");
  const [shopInput, setShopInput] = useState(account?.shopName ?? "");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const selectedPlan = PLANS.find((p) => p.id === plan)!;
  const selectedChannel = CHANNELS.find((c) => c.id === method)!;
  const transferInfo = MANAGER_TRANSFER_ACCOUNTS[method];
  const price = cycle === "YEARLY" ? selectedPlan.yearly : selectedPlan.monthly;

  const handleCopyNumber = async (num: string) => {
    try {
      await navigator.clipboard?.writeText(num);
    } catch {
      // fallback ignored
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const openWhatsAppWithReceipt = (requestId?: string) => {
    const shopLabel = account?.shopName || shopInput.trim() || "عميل جديد";
    const userLabel = account?.username ? ` (${account.username})` : "";
    const text = [
      `مرحباً، أرسلت طلب ${isLoggedIn ? "تجديد اشتراك" : "اشتراك جديد"} في تطبيق كاشير:`,
      `• المحل: ${shopLabel}${userLabel}`,
      `• الباقة: ${selectedPlan.name} (${cycle === "YEARLY" ? "سنوي" : "شهري"})`,
      `• المبلغ: ₪${price}`,
      `• طريقة الدفع: ${selectedChannel.label}`,
      requestId ? `• رقم الطلب: ${requestId}` : "",
      note.trim() ? `• ملاحظة: ${note.trim()}` : "",
      receiptUrl ? "• تم إرفاق صورة الإيصال في النظام وسأرسلها هنا أيضاً للتأكيد." : "",
    ]
      .filter(Boolean)
      .join("\n");

    const waUrl = `https://wa.me/972597487181?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer") || (window.location.href = waUrl);
  };

  const handleActivateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!authToken) {
      setMsg({ type: "err", text: "سجّل الدخول بحسابك أولاً ثم أدخل كود التفعيل." });
      return;
    }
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
      onActivated?.(data.account);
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
    setMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const img = new Image();
      img.onload = () => {
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setReceiptUrl(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setReceiptUrl(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = () => setReceiptUrl(reader.result as string);
      img.src = reader.result;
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
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`${API_BASE}/api/mobile/subscription/receipt`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          plan,
          billingCycle: cycle,
          paymentMethod: method,
          receiptImageUrl: receiptUrl,
          shopName: account?.shopName || shopInput.trim() || "عميل جديد",
          note: note.trim() || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; requestId?: string; error?: string };
      if (!res.ok || !data.ok) {
        setMsg({ type: "err", text: data.error || "تعذر إرسال الإيصال" });
        return;
      }
      if (data.requestId) {
        addTrackedReceipt({
          id: data.requestId,
          shopName: account?.shopName || shopInput.trim() || "عميل جديد",
          planLabel: selectedPlan.name,
          cycleLabel: cycle === "YEARLY" ? "سنوي" : "شهري",
        });
      }
      openWhatsAppWithReceipt(data.requestId);
      setMsg({ type: "ok", text: "تم إرسال الإيصال لصفحة المدير وتوجيهك للواتساب بنجاح!" });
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
          <b style={{ fontSize: 16 }}>{title}</b>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 0, background: "transparent", fontSize: 22, fontWeight: 900, color: "var(--ck-text-muted)", cursor: "pointer" }}
          >
            ×
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: isLoggedIn ? "1fr 1fr" : "1fr", gap: 6, padding: 4, borderRadius: 12, background: "var(--ck-bg)" }}>
          {isLoggedIn && (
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
          )}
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
            الباقات والتحويل الإلكتروني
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

        {tab === "CODE" && isLoggedIn ? (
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
                  color: "var(--ck-text)",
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
                  color: "var(--ck-text)",
                }}
              >
                اشتراك سنوي (وفر أكثر)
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
                    color: "var(--ck-text)",
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 900 }}>{p.name}</div>
                  <div style={{ fontSize: 10, color: "var(--ck-text-muted)" }}>{p.desc}</div>
                  <div style={{ fontSize: 15, fontWeight: 900, color: "var(--ck-accent)", marginTop: 4 }}>
                    ₪{cycle === "YEARLY" ? p.yearly : p.monthly}
                  </div>
                </button>
              ))}
            </div>

            {!isLoggedIn && (
              <div>
                <label className="ck-label" style={{ display: "block", marginBottom: 4 }}>اسم المحل</label>
                <input
                  className="ck-input"
                  value={shopInput}
                  onChange={(e) => setShopInput(e.target.value)}
                  placeholder="مثال: سوبرماركت البركة"
                />
              </div>
            )}

            <label className="ck-label">طريقة التحويل</label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              {CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setMethod(ch.id);
                    setCopied(false);
                  }}
                  style={{
                    padding: 8,
                    borderRadius: 10,
                    fontSize: 11,
                    fontWeight: 800,
                    border: method === ch.id ? "2px solid var(--ck-emerald-700)" : "1px solid var(--ck-border)",
                    background: method === ch.id ? "var(--ck-emerald-50)" : "var(--ck-surface)",
                    color: "var(--ck-text)",
                  }}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            <div
              style={{
                borderRadius: 14,
                padding: 12,
                background: "var(--ck-emerald-50)",
                border: "1.5px solid var(--ck-emerald-600)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <b style={{ fontSize: 12, color: "var(--ck-accent-strong)" }}>حوّل المبلغ على حساب المدير</b>
                <span style={{ fontSize: 13, fontWeight: 900, color: "var(--ck-accent)" }}>
                  المبلغ المطلوب: ₪{price}
                </span>
              </div>

              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--ck-text-muted)" }}>
                {transferInfo.label}
                {transferInfo.subtitle ? ` (${transferInfo.subtitle})` : ""}
              </div>

              {transferInfo.accountNumber ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "var(--ck-surface)",
                    border: "1px solid var(--ck-border)",
                  }}
                >
                  <span
                    dir="ltr"
                    style={{
                      fontFamily: "monospace",
                      fontSize: 14,
                      fontWeight: 900,
                      color: "var(--ck-text)",
                      overflowWrap: "anywhere",
                      wordBreak: "break-all",
                      lineHeight: 1.4,
                    }}
                  >
                    {transferInfo.accountNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyNumber(transferInfo.accountNumber!)}
                    style={{
                      flexShrink: 0,
                      border: 0,
                      borderRadius: 8,
                      padding: "6px 12px",
                      background: copied ? "var(--ck-success)" : "var(--ck-emerald-700)",
                      color: "#fff",
                      fontSize: 11,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {copied ? "تم النسخ" : "نسخ"}
                  </button>
                </div>
              ) : (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 10,
                    background: "var(--ck-surface)",
                    border: "1px solid var(--ck-border)",
                    fontSize: 12,
                    fontWeight: 800,
                    color: "var(--ck-text)",
                  }}
                >
                  {transferInfo.emptyMessage}
                </div>
              )}
            </div>

            <label className="ck-label">صورة إيصال التحويل</label>
            <input type="file" accept="image/*" onChange={handlePickReceipt} style={{ fontSize: 12 }} />
            {receiptUrl && (
              <img
                src={receiptUrl}
                alt="معاينة الإيصال"
                style={{ maxHeight: 140, borderRadius: 12, objectFit: "contain", border: "1px solid var(--ck-border)", background: "var(--ck-bg)" }}
              />
            )}
            <input
              className="ck-input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة أو رقم المرسل (اختياري)"
            />
            <button type="submit" disabled={loading} className="ck-btn ck-btn--primary" style={{ width: "100%" }}>
              {loading ? "جاري الإرسال..." : "إرسال الإيصال والتوجيه للواتساب"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
