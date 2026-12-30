import React from "react";
import { BUSINESS_OPTIONS, type BusinessType, type LocalAccount } from "../types";

export function MarketerDemoView({
  account,
  onSelect,
  onLogout,
}: {
  account: LocalAccount;
  onSelect: (businessType: BusinessType, role: "ADMIN" | "WAITER") => void;
  onLogout: () => void;
}) {
  const canAdmin = account.marketerCanAdmin !== false;
  const canStaff = account.marketerCanStaff !== false;

  return (
    <div className="ck-glass" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <div className="ck-glass__glow" aria-hidden="true"><i /><i /></div>

      <header className="ck-header">
        <div className="ck-container">
          <div className="ck-header__top">
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div style={{ width: 40, height: 40, borderRadius: 12, overflow: "hidden", flexShrink: 0 }}>
                <img src="./logo.png" alt="كاشير" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </div>
              <div className="ck-header__shop">
                <h1 className="ck-header__title ck-truncate" style={{ fontSize: 18 }}>
                  بوابة المسوق الميداني
                </h1>
                <p className="ck-header__subtitle ck-truncate">
                  عرض وهمي أوفلاين · {account.ownerName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              style={{
                border: "1px solid var(--glass-line)",
                borderRadius: 12,
                padding: "8px 12px",
                background: "rgba(var(--red), 0.10)",
                color: "rgb(var(--red))",
                fontSize: 12,
                fontWeight: 800,
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              خروج
            </button>
          </div>
        </div>
      </header>

      <main
        className="ck-container ck-stack"
        style={{
          flex: 1,
          paddingTop: 16,
          paddingBottom: "calc(var(--ck-safe-bottom) + 28px)",
          gap: 12,
        }}
      >
        <div className="ck-banner" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <span className="ck-badge ck-badge--info">يعمل بدون إنترنت</span>
            <b style={{ fontSize: 14, color: "var(--ck-text)" }}>اختر الواجهة للشرح الميداني</b>
          </div>
          <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: "var(--ck-text-muted)", fontWeight: 600 }}>
            تفتح كل واجهة ببيانات وأصناف وفواتير وهمية محفوظة على جهازك فقط. لا يمكنك الوصول لحسابات المشتركين، ولا يُنشأ أي حساب جديد في لوحة المدير.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 12,
          }}
        >
          {BUSINESS_OPTIONS.map((biz) => {
            const allowStaff = canStaff && biz.value !== "DEBT_BOOK";
            return (
              <div
                key={biz.value}
                className="ck-card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: 16,
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <b style={{ fontSize: 15, fontWeight: 900, color: "var(--ck-text)" }}>{biz.label}</b>
                    <span className="ck-badge ck-badge--awaiting">عرض وهمي</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12, lineHeight: 1.5, color: "var(--ck-text-muted)" }}>
                    {biz.description}
                  </p>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {canAdmin && (
                    <button
                      type="button"
                      className="ck-btn ck-btn--primary"
                      style={{ flex: 1, minHeight: 42, fontSize: 12 }}
                      onClick={() => onSelect(biz.value, "ADMIN")}
                    >
                      واجهة المدير
                    </button>
                  )}
                  {allowStaff && (
                    <button
                      type="button"
                      className="ck-btn"
                      style={{
                        flex: 1,
                        minHeight: 42,
                        fontSize: 12,
                        background: "rgba(var(--teal), 0.12)",
                        color: "rgb(var(--teal))",
                        border: "1px solid rgba(var(--teal), 0.34)",
                        fontWeight: 800,
                      }}
                      onClick={() => onSelect(biz.value, "WAITER")}
                    >
                      واجهة الموظف
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
