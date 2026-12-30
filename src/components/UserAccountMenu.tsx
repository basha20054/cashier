"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { logout } from "@/app/login/actions";

export type AccountMenuUser = {
  name: string;
  username: string;
  phone: string | null;
  branchName: string;
  businessLabel: string;
  role: "SUPER_ADMIN" | "ADMIN" | "WAITER" | "FIELD_MARKETER";
  createdAt: string;
};

export default function UserAccountMenu({ user }: { user: AccountMenuUser }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"INFO" | "EDIT" | "PASSWORD" | "LOGOUT">("INFO");

  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [shopName, setShopName] = useState(user.branchName);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const initial = (user.name.trim().charAt(0) || "م").toUpperCase();
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  const roleLabel =
    user.role === "SUPER_ADMIN"
      ? "المدير العام"
      : user.role === "FIELD_MARKETER"
        ? "مسوق ميداني"
        : user.role === "ADMIN"
          ? "مدير"
          : "موظف";
  const createdFormatted = new Intl.DateTimeFormat("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(user.createdAt));

  const resetPanel = () => {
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
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim() || null,
          ...(isAdmin ? { shopName: shopName.trim() } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "تعذر تحديث المعلومات" });
        return;
      }
      setMsg({ type: "ok", text: "تم تحديث معلوماتك بنجاح" });
      setView("INFO");
      router.refresh();
    } catch {
      setMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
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
      const res = await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
      setMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setLoading(false);
    }
  };

  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          resetPanel();
          setOpen((o) => !o);
        }}
        className="ck-account-btn"
      >
        <span className={`ck-account-btn__dot${online ? "" : " is-offline"}`} aria-hidden="true" />
        <span className="ck-account-btn__avatar">
          {initial}
        </span>
        <span className="max-w-[110px] truncate">{user.name}</span>
      </button>

      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[110] bg-black/20"
          />

          <div
            className="ck-account-popover fixed left-3 top-[calc(env(safe-area-inset-top,0px)+66px)] z-[120] max-h-[75dvh] w-[min(296px,calc(100vw-24px))] overflow-y-auto rounded-2xl p-4 sm:absolute sm:left-0 sm:top-full sm:mt-2 sm:w-80"
          >
            <div className="mb-3 flex items-center justify-between border-b border-[#d7ece7] pb-3 dark:border-[#1a434d]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#0b888f] text-base font-black text-white">
                  {initial}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-black">{user.name}</div>
                  <div className="truncate text-xs text-[#547276] dark:text-[#8eb5b9]" dir="ltr">
                    @{user.username}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-1 text-lg font-black text-[#547276] hover:bg-[#f2fbf8]"
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            {msg && (
              <div
                className={`mb-3 rounded-xl px-3 py-2 text-xs font-bold ${
                  msg.type === "ok"
                    ? "bg-[#e0f5ec] text-[#1c8a5f]"
                    : "bg-[#fdeaea] text-[#d64545]"
                }`}
              >
                {msg.text}
              </div>
            )}

            {view === "INFO" && (
              <div className="flex flex-col gap-2.5 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-[#f2fbf8] px-3 py-2.5 dark:bg-[#0e2e35]">
                  <span className="text-[#547276] dark:text-[#8eb5b9]">كلمة المرور</span>
                  <div className="flex items-center gap-2">
                    <span dir="ltr" className="font-mono font-bold tracking-widest">••••••••</span>
                    <button
                      type="button"
                      onClick={() => { setMsg(null); setView("PASSWORD"); }}
                      className="rounded-lg bg-[#0b888f] px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      تغيير كلمة المرور
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[#f2fbf8] px-3 py-2 dark:bg-[#0e2e35]">
                  <span className="text-[#547276] dark:text-[#8eb5b9]">رقم الهاتف</span>
                  <b dir="ltr">{user.phone || "غير مضاف"}</b>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[#f2fbf8] px-3 py-2 dark:bg-[#0e2e35]">
                  <span className="text-[#547276] dark:text-[#8eb5b9]">المحل والنشاط</span>
                  <b>{user.branchName} · {user.businessLabel}</b>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[#f2fbf8] px-3 py-2 dark:bg-[#0e2e35]">
                  <span className="text-[#547276] dark:text-[#8eb5b9]">نوع الحساب</span>
                  <b>{roleLabel}</b>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[#f2fbf8] px-3 py-2 dark:bg-[#0e2e35]">
                  <span className="text-[#547276] dark:text-[#8eb5b9]">تاريخ الإنشاء</span>
                  <b>{createdFormatted}</b>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setMsg(null); setView("EDIT"); }}
                    className="min-h-10 rounded-xl bg-[#0b888f] text-xs font-extrabold text-white"
                  >
                    تعديل المعلومات
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMsg(null); setView("LOGOUT"); }}
                    className="min-h-10 rounded-xl bg-[#fdeaea] text-xs font-extrabold text-[#d64545]"
                  >
                    تسجيل الخروج
                  </button>
                </div>
              </div>
            )}

            {view === "EDIT" && (
              <form onSubmit={handleSaveProfile} className="flex flex-col gap-2.5 text-xs">
                <label className="font-bold text-[#547276]">الاسم الكامل</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="min-h-10 rounded-xl border border-[#d7ece7] px-3 text-sm dark:border-[#1a434d] dark:bg-[#0e2e35]"
                />
                <label className="font-bold text-[#547276]">رقم الهاتف</label>
                <input
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+972..."
                  className="min-h-10 rounded-xl border border-[#d7ece7] px-3 text-sm dark:border-[#1a434d] dark:bg-[#0e2e35]"
                />
                {isAdmin && (
                  <>
                    <label className="font-bold text-[#547276]">اسم المحل</label>
                    <input
                      required
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      className="min-h-10 rounded-xl border border-[#d7ece7] px-3 text-sm dark:border-[#1a434d] dark:bg-[#0e2e35]"
                    />
                  </>
                )}
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <button type="submit" disabled={loading} className="min-h-10 rounded-xl bg-[#0b888f] font-extrabold text-white">
                    {loading ? "جاري الحفظ..." : "حفظ التعديلات"}
                  </button>
                  <button type="button" onClick={() => setView("INFO")} className="min-h-10 rounded-xl border border-[#d7ece7] font-bold">
                    رجوع
                  </button>
                </div>
              </form>
            )}

            {view === "PASSWORD" && (
              <form onSubmit={handleChangePassword} className="flex flex-col gap-2.5 text-xs">
                <label className="font-bold text-[#547276]">كلمة المرور الحالية</label>
                <input
                  required
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="min-h-10 rounded-xl border border-[#d7ece7] px-3 text-sm dark:border-[#1a434d] dark:bg-[#0e2e35]"
                />
                <label className="font-bold text-[#547276]">كلمة المرور الجديدة (8 أحرف على الأقل)</label>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="min-h-10 rounded-xl border border-[#d7ece7] px-3 text-sm dark:border-[#1a434d] dark:bg-[#0e2e35]"
                />
                <label className="font-bold text-[#547276]">تأكيد كلمة المرور الجديدة</label>
                <input
                  required
                  type="password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="min-h-10 rounded-xl border border-[#d7ece7] px-3 text-sm dark:border-[#1a434d] dark:bg-[#0e2e35]"
                />
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <button type="submit" disabled={loading} className="min-h-10 rounded-xl bg-[#0b888f] font-extrabold text-white">
                    {loading ? "جاري التحديث..." : "تغيير كلمة المرور"}
                  </button>
                  <button type="button" onClick={() => setView("INFO")} className="min-h-10 rounded-xl border border-[#d7ece7] font-bold">
                    رجوع
                  </button>
                </div>
              </form>
            )}

            {view === "LOGOUT" && (
              <div className="flex flex-col gap-3 text-center text-xs">
                <p className="font-bold text-sm">هل أنت متأكد من تسجيل الخروج؟</p>
                <div className="grid grid-cols-2 gap-2">
                  <form action={logout}>
                    <button type="submit" className="min-h-10 w-full rounded-xl bg-[#d64545] font-extrabold text-white">
                      نعم، تسجيل الخروج
                    </button>
                  </form>
                  <button type="button" onClick={() => setView("INFO")} className="min-h-10 rounded-xl border border-[#d7ece7] font-bold">
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
