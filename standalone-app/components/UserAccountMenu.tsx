import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LocalAccount } from "../types";
import { API_BASE } from "../store";
import {
  authenticateBiometric,
  checkBiometric,
  getBiometryLabel,
  getPermissionStatus,
  isBiometricEnabled,
  requestAllPermissions,
  setBiometricEnabled,
  type BiometryType,
  type PermissionStatus,
} from "../deviceSecurity";

export function UserAccountMenu({
  account,
  businessLabel,
  authToken,
  onPermissionsGranted,
  onUpdateAccount,
  onLogout,
}: {
  account: LocalAccount;
  businessLabel: string;
  authToken: string;
  onPermissionsGranted?: () => void;
  onUpdateAccount: (patch: Partial<LocalAccount>) => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [anchorPos, setAnchorPos] = useState<{ top: number; left: number }>({ top: 72, left: 12 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [view, setView] = useState<"INFO" | "EDIT" | "PASSWORD" | "LOGOUT">("INFO");

  const [name, setName] = useState(account.ownerName);
  const [phone, setPhone] = useState(account.phone ?? "");
  const [shopName, setShopName] = useState(account.shopName);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [bioCap, setBioCap] = useState<{ available: boolean; biometryType: BiometryType }>({
    available: false,
    biometryType: "NONE",
  });
  const [bioOn, setBioOn] = useState<boolean>(() => isBiometricEnabled());
  const [permStatus, setPermStatus] = useState<PermissionStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all([checkBiometric(), getPermissionStatus()]).then(([bio, perms]) => {
      if (!active) return;
      setBioOn(isBiometricEnabled());
      setBioCap(bio);
      setPermStatus(perms);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const handleToggleBiometric = async () => {
    setMsg(null);
    const label = getBiometryLabel(bioCap.biometryType);
    if (bioOn) {
      setBiometricEnabled(false);
      setBioOn(false);
      setMsg({ type: "ok", text: `تم إيقاف الفتح بـ${label}` });
      return;
    }
    const res = await authenticateBiometric(`تفعيل الفتح عبر ${label}`);
    if (res.ok) {
      setBiometricEnabled(true, account.id);
      setBioOn(true);
      setMsg({ type: "ok", text: `تم تفعيل الفتح بـ${label} بنجاح` });
    } else if (!res.cancelled) {
      setMsg({ type: "err", text: res.error || `تعذر تفعيل ${label}` });
    }
  };

  const handleRequestPerms = async () => {
    setMsg(null);
    const next = await requestAllPermissions();
    setPermStatus(next);
    if (next.notifications) {
      onPermissionsGranted?.();
    }
    if (next.camera && next.notifications) {
      setMsg({ type: "ok", text: "تم تفعيل الكاميرا والإشعارات بنجاح" });
    } else {
      setMsg({ type: "err", text: "بعض الأذونات غير مفعلة — يمكنك تفعيلها من إعدادات الجهاز." });
    }
  };

  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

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
        ref={btnRef}
        type="button"
        onClick={() => {
          resetPanel();
          if (btnRef.current) {
            const r = btnRef.current.getBoundingClientRect();
            setAnchorPos({
              top: Math.round(r.bottom + 8),
              left: Math.max(12, Math.min(Math.round(r.left), window.innerWidth - (isWide ? 320 : 296) - 12)),
            });
          }
          setOpen((o) => !o);
        }}
        className="ck-account-btn"
      >
        <span className={`ck-account-btn__dot${online ? "" : " is-offline"}`} aria-hidden="true" />
        <span className="ck-account-btn__avatar">
          {initial}
        </span>
        <span className="ck-account-btn__name" style={{ maxWidth: 100, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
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
                background: "rgba(0,0,0,0.18)",
              }}
            />

            <div
              className="ck-account-popover"
              style={{
                position: "fixed",
                left: anchorPos.left,
                top: anchorPos.top,
                width: isWide ? 320 : "min(296px, calc(100vw - 24px))",
                zIndex: 120,
                padding: 15,
                borderRadius: 20,
                maxHeight: `calc(100dvh - ${anchorPos.top + 20}px)`,
                overflowY: "auto",
              }}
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

                {bioCap.available && (
                  <div style={rowStyle}>
                    <span style={{ color: "var(--ck-text-muted)" }}>{getBiometryLabel(bioCap.biometryType)}</span>
                    <button
                      type="button"
                      onClick={() => void handleToggleBiometric()}
                      className={`ck-acc-sec-btn${bioOn ? " is-on" : ""}`}
                    >
                      {bioOn ? "مفعّل ✓" : "تفعيل"}
                    </button>
                  </div>
                )}

                {permStatus && (
                  <div style={rowStyle}>
                    <span style={{ color: "var(--ck-text-muted)" }}>الكاميرا والإشعارات</span>
                    <button
                      type="button"
                      onClick={() => void handleRequestPerms()}
                      className={`ck-acc-sec-btn${permStatus.camera && permStatus.notifications ? " is-on" : ""}`}
                    >
                      {permStatus.camera && permStatus.notifications ? "مفعّلة ✓" : "تفعيل"}
                    </button>
                  </div>
                )}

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
