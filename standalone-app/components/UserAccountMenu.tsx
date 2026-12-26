import React, { useState } from "react";
import { createPortal } from "react-dom";
import type { LocalAccount } from "../types";
import { API_BASE } from "../store";

export function UserAccountMenu({
  account,
  businessLabel,
  authToken,
  onUpdateAccount,
  onLogout,
}: {
  account: LocalAccount;
  businessLabel: string;
  authToken: string;
  onUpdateAccount: (patch: Partial<LocalAccount>) => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"INFO" | "EDIT" | "PASSWORD" | "LOGOUT">("INFO");

  const [name, setName] = useState(account.ownerName);
  const [phone, setPhone] = useState(account.phone ?? "");
  const [shopName, setShopName] = useState(account.shopName);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const initial = (account.ownerName.trim().charAt(0) || "م").toUpperCase();
  const isAdmin = account.role !== "WAITER";
  const roleLabel = isAdmin ? "مدير" : "موظف";
  const createdFormatted = new Intl.DateTimeFormat("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(account.createdAt));

  const isWide = typeof window !== "undefined" && window.innerWidth >= 640;

  const resetPanel = () => {
    setName(account.ownerName);
    setPhone(account.phone ?? "");
    setShopName(account.shopName);
    setView("INFO");
    setMsg(null);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mobile/account`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
          ...(isAdmin ? { shopName: shopName.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        name?: string;
        phone?: string | null;
        shopName?: string;
        error?: string;
      };
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "تعذر تحديث المعلومات" });
        return;
      }
      onUpdateAccount({
        ownerName: data.name ?? name.trim(),
        phone: data.phone ?? (phone.trim() || null),
        shopName: data.shopName || account.shopName,
      });
      setMsg({ type: "ok", text: "تم تحديث معلوماتك بنجاح" });
      setView("INFO");
    } catch {
      setMsg({ type: "err", text: "تعديل المعلومات يتطلب اتصالاً بالإنترنت." });
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (newPassword.length < 8) {
      setMsg({ type: "err", text: "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل" });
      return;
    }
    if (newPassword !== confirmPassword) {
      setMsg({ type: "err", text: "كلمة المرور الجديدة وتأكيدها غير متطابقتين" });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/mobile/account`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "تعذر تغيير كلمة المرور" });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMsg({ type: "ok", text: "تم تغيير كلمة المرور بنجاح" });
      setView("INFO");
    } catch {
      setMsg({ type: "err", text: "تغيير كلمة المرور يتطلب اتصالاً بالإنترنت." });
    } finally {
      setLoading(false);
    }
  };

  const rowStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "10px 12px",
    borderRadius: 12,
    background: "var(--ck-bg)",
    fontSize: 12,
  };

  return (
    <div style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => {
          resetPanel();
          setOpen((o) => !o);
        }}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          borderRadius: 999,
          border: "1px solid rgba(255,255,255,0.28)",
          background: "rgba(255,255,255,0.14)",
          color: "#fff",
          padding: "4px 12px 4px 4px",
          fontSize: 12,
          fontWeight: 700,
          cursor: "pointer",
        }}
      >
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: 999,
            background: "#fff",
            color: "var(--ck-emerald-700)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontWeight: 900,
            fontSize: 13,
          }}
        >
          {initial}
        </span>
        <span style={{ maxWidth: 100, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {account.ownerName}
        </span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              onClick={() => setOpen(false)}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 110,
                background: "rgba(0,0,0,0.48)",
              }}
            />

            <div
              className="ck-card"
              style={
                isWide
                  ? {
                      position: "fixed",
                      left: 24,
                      top: 76,
                      width: 380,
                      zIndex: 120,
                      padding: 20,
                      borderRadius: 22,
                      maxHeight: "85dvh",
                      overflowY: "auto",
                      boxShadow: "0 16px 36px rgba(0,0,0,0.24)",
                      color: "var(--ck-text)",
                    }
                  : {
                      position: "fixed",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      zIndex: 120,
                      padding: "18px 16px calc(var(--ck-safe-bottom) + 28px)",
                      borderRadius: "24px 24px 0 0",
                      maxHeight: "90dvh",
                      overflowY: "auto",
                      boxShadow: "0 -12px 32px rgba(0,0,0,0.28)",
                      color: "var(--ck-text)",
                    }
              }
            >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, marginBottom: 12, borderBottom: "1px solid var(--ck-border)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <span
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 999,
                    background: "var(--ck-emerald-700)",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 900,
                    fontSize: 16,
                    flexShrink: 0,
                  }}
                >
                  {initial}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 900 }} className="ck-truncate">{account.ownerName}</div>
                  {account.username && (
                    <div style={{ fontSize: 11, color: "var(--ck-text-muted)" }} dir="ltr">@{account.username}</div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{ border: 0, background: "transparent", fontSize: 22, fontWeight: 900, color: "var(--ck-text-muted)", cursor: "pointer" }}
              >
                ×
              </button>
            </div>

            {msg && (
              <div
                style={{
                  marginBottom: 10,
                  padding: "9px 12px",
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

            {view === "INFO" && (
              <div className="ck-stack ck-stack-sm">
                <div style={rowStyle}>
                  <span style={{ color: "var(--ck-text-muted)" }}>كلمة المرور</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span dir="ltr" style={{ fontWeight: 900, letterSpacing: 2 }}>••••••••</span>
                    <button
                      type="button"
                      onClick={() => { setMsg(null); setView("PASSWORD"); }}
                      style={{ border: 0, borderRadius: 8, padding: "5px 10px", background: "var(--ck-emerald-700)", color: "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                    >
                      تغيير كلمة المرور
                    </button>
                  </div>
                </div>

                <div style={rowStyle}>
                  <span style={{ color: "var(--ck-text-muted)" }}>رقم الهاتف</span>
                  <b dir="ltr">{account.phone || "غير مضاف"}</b>
                </div>

                <div style={rowStyle}>
                  <span style={{ color: "var(--ck-text-muted)" }}>المحل والنشاط</span>
                  <b>{account.shopName} · {businessLabel}</b>
                </div>

                <div style={rowStyle}>
                  <span style={{ color: "var(--ck-text-muted)" }}>نوع الحساب</span>
                  <b>{roleLabel}</b>
                </div>

                <div style={rowStyle}>
                  <span style={{ color: "var(--ck-text-muted)" }}>تاريخ الإنشاء</span>
                  <b>{createdFormatted}</b>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 6 }}>
                  <button
                    type="button"
                    onClick={() => { setMsg(null); setView("EDIT"); }}
                    className="ck-btn ck-btn--primary"
                    style={{ fontSize: 12 }}
                  >
                    تعديل المعلومات
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMsg(null); setView("LOGOUT"); }}
                    className="ck-btn"
                    style={{ fontSize: 12, background: "var(--ck-danger-bg)", color: "var(--ck-danger)" }}
                  >
                    تسجيل الخروج
                  </button>
                </div>
              </div>
            )}

            {view === "EDIT" && (
              <form onSubmit={handleSaveProfile} className="ck-stack ck-stack-sm">
                <label className="ck-label">الاسم الكامل</label>
                <input className="ck-input" required value={name} onChange={(e) => setName(e.target.value)} />
                <label className="ck-label">رقم الهاتف</label>
                <input className="ck-input" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+972..." />
                {isAdmin && (
                  <>
                    <label className="ck-label">اسم المحل</label>
                    <input className="ck-input" required value={shopName} onChange={(e) => setShopName(e.target.value)} />
                  </>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button type="submit" disabled={loading} className="ck-btn ck-btn--primary" style={{ fontSize: 12 }}>
                    {loading ? "جاري الحفظ..." : "حفظ التعديلات"}
                  </button>
                  <button type="button" onClick={() => setView("INFO")} className="ck-btn" style={{ fontSize: 12, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", color: "var(--ck-text)" }}>
                    رجوع
                  </button>
                </div>
              </form>
            )}

            {view === "PASSWORD" && (
              <form onSubmit={handleChangePassword} className="ck-stack ck-stack-sm">
                <label className="ck-label">كلمة المرور الحالية</label>
                <input className="ck-input" type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
                <label className="ck-label">كلمة المرور الجديدة (8 أحرف على الأقل)</label>
                <input className="ck-input" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                <label className="ck-label">تأكيد كلمة المرور الجديدة</label>
                <input className="ck-input" type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button type="submit" disabled={loading} className="ck-btn ck-btn--primary" style={{ fontSize: 12 }}>
                    {loading ? "جاري التحديث..." : "تغيير كلمة المرور"}
                  </button>
                  <button type="button" onClick={() => setView("INFO")} className="ck-btn" style={{ fontSize: 12, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", color: "var(--ck-text)" }}>
                    رجوع
                  </button>
                </div>
              </form>
            )}

            {view === "LOGOUT" && (
              <div className="ck-stack ck-stack-sm" style={{ textAlign: "center" }}>
                <p style={{ margin: "6px 0", fontSize: 14, fontWeight: 800 }}>هل أنت متأكد من تسجيل الخروج؟</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onLogout();
                    }}
                    className="ck-btn"
                    style={{ fontSize: 12, background: "var(--ck-danger)", color: "#fff" }}
                  >
                    نعم، تسجيل الخروج
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("INFO")}
                    className="ck-btn"
                    style={{ fontSize: 12, border: "1px solid var(--ck-border)", background: "var(--ck-surface)", color: "var(--ck-text)" }}
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>
          </>,
          document.body,
        )}
    </div>
  );
}
