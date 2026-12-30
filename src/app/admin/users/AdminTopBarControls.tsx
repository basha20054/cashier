"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type AdminPendingReceiptSummary = {
  id: string;
  displayName: string;
  plan: string;
  billingCycle: string;
  amountCents: number;
  createdAtLabel: string;
};

export function AdminDrawerTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("cashier:admin-drawer", { detail: { open: true } }))}
      aria-label="فتح قائمة المزيد"
      className="ck-header__icon-btn shrink-0"
      title="المزيد"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <path d="M4 7h16M4 12h16M4 17h16" />
      </svg>
    </button>
  );
}

export function AdminBellButton({ initialCount = 0 }: { initialCount?: number }) {
  const [count, setCount] = useState(initialCount);
  const [items, setItems] = useState<AdminPendingReceiptSummary[]>([]);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; arrowLeft: number }>({
    top: 72,
    left: 12,
    arrowLeft: 28,
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const computePos = useCallback(() => {
    const el = btnRef.current;
    if (!el || typeof window === "undefined") return;
    const r = el.getBoundingClientRect();
    const panelW = Math.min(336, window.innerWidth - 24);
    const bellCenter = r.left + r.width / 2;
    const left = Math.max(12, Math.min(Math.round(bellCenter - panelW / 2), window.innerWidth - panelW - 12));
    const arrowLeft = Math.max(20, Math.min(Math.round(bellCenter - left), panelW - 20));
    setPos({
      top: Math.round(r.bottom + 12),
      left,
      arrowLeft,
    });
  }, []);

  const closePanel = useCallback(() => {
    setOpen(false);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setMounted(false);
    }, 260);
  }, []);

  const openPanel = useCallback(() => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    computePos();
    setMounted(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setOpen(true));
    });
  }, [computePos]);

  const togglePanel = () => {
    if (open) closePanel();
    else openPanel();
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onCount = (e: Event) => {
      const detail = (e as CustomEvent<{ count?: number; items?: AdminPendingReceiptSummary[] }>).detail;
      if (typeof detail?.count === "number") setCount(detail.count);
      if (Array.isArray(detail?.items)) setItems(detail.items);
    };
    const onDrawer = (e: Event) => {
      if ((e as CustomEvent<{ open?: boolean }>).detail?.open) closePanel();
    };
    window.addEventListener("cashier:pending-receipts", onCount);
    window.addEventListener("cashier:admin-drawer", onDrawer);
    return () => {
      window.removeEventListener("cashier:pending-receipts", onCount);
      window.removeEventListener("cashier:admin-drawer", onDrawer);
    };
  }, [closePanel]);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePanel();
    };
    const onMove = () => computePos();
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [mounted, closePanel, computePos]);

  const goToReceipts = (receiptId?: string) => {
    closePanel();
    window.dispatchEvent(new CustomEvent("cashier:admin-tab", { detail: { tab: "receipts", receiptId } }));
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={togglePanel}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={count > 0 ? `إشعارات الإيصالات (${count} جديد)` : "إشعارات الإيصالات"}
        className={`ck-bell-btn shrink-0${open ? " is-open" : ""}`}
        title="إيصالات الاشتراكات"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {count > 0 && <span className="ck-bell-btn__badge ck-num">{count}</span>}
      </button>

      {mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className={`ck-notif-backdrop${open ? " is-open" : ""}`}
              onClick={closePanel}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-label="شريط الإشعارات"
              className={`ck-notif-panel${open ? " is-open" : ""}`}
              style={{
                top: pos.top,
                left: pos.left,
                transformOrigin: `${pos.arrowLeft}px top`,
              }}
            >
              <span
                className="ck-notif-panel__arrow"
                style={{ left: pos.arrowLeft }}
                aria-hidden="true"
              />

              <div className="ck-notif-panel__head">
                <div className="flex items-center gap-2 min-w-0">
                  <b className="text-[13px] font-black text-[var(--ck-text)]">الإشعارات</b>
                  {count > 0 ? (
                    <span className="ck-num rounded-full bg-gradient-to-l from-[#f59e0b] to-[#ea580c] px-2 py-0.5 text-[10px] font-black text-white">
                      {count} جديد
                    </span>
                  ) : (
                    <span className="rounded-full bg-[var(--ck-emerald-50)] px-2 py-0.5 text-[10px] font-bold text-[var(--ck-text-muted)]">
                      محدّث
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closePanel}
                  aria-label="إغلاق الإشعارات"
                  className="grid size-7 place-items-center rounded-lg border-0 bg-transparent text-lg font-black text-[var(--ck-text-muted)] hover:bg-[var(--ck-emerald-50)]/60"
                >
                  ×
                </button>
              </div>

              <div className="ck-notif-panel__list">
                {items.length > 0 ? (
                  items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="ck-notif-item"
                      onClick={() => goToReceipts(item.id)}
                    >
                      <span className="ck-notif-item__dot" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-black text-[var(--ck-text)]">
                          وصل جديد · {item.displayName}
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-[var(--ck-text-muted)]">
                          {item.plan === "PRO" ? "متقدمة" : "أساسية"} · {item.billingCycle === "YEARLY" ? "سنوي" : "شهري"} · ₪{(item.amountCents / 100).toFixed(0)}
                        </div>
                        <div className="mt-0.5 text-[10px] font-semibold text-[var(--ck-text-muted)]" dir="ltr">
                          {item.createdAtLabel}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-black text-[#c95224]">عرض</span>
                    </button>
                  ))
                ) : (
                  <div className="ck-notif-empty">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    <span>
                      {count > 0
                        ? `لديك ${count} إيصال جديد بانتظار المراجعة`
                        : "لا توجد إيصالات جديدة بانتظار المراجعة"}
                    </span>
                  </div>
                )}
              </div>

              <div className="ck-notif-panel__foot">
                <button
                  type="button"
                  onClick={() => goToReceipts()}
                  className="ck-notif-panel__all"
                >
                  عرض جميع إيصالات الاشتراكات
                </button>
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
