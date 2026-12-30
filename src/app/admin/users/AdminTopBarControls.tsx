"use client";

import { useEffect, useState } from "react";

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

  useEffect(() => {
    const onCount = (e: Event) => {
      const next = (e as CustomEvent<{ count?: number }>).detail?.count;
      if (typeof next === "number") setCount(next);
    };
    window.addEventListener("cashier:pending-receipts", onCount);
    return () => window.removeEventListener("cashier:pending-receipts", onCount);
  }, []);

  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent("cashier:admin-tab", { detail: { tab: "receipts" } }))}
      aria-label={count > 0 ? `إشعارات الإيصالات (${count} جديد)` : "إشعارات الإيصالات"}
      className="ck-bell-btn shrink-0"
      title="إيصالات الاشتراكات"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
      {count > 0 && <span className="ck-bell-btn__badge ck-num">{count}</span>}
    </button>
  );
}
