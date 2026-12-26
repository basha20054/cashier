"use client";
import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavIcon = "home" | "items" | "sell" | "invoices" | "tables" | "more";
export type NavItem = { href: string; label: string; icon: NavIcon; match: string[] };

const ICONS: Record<NavIcon, React.ReactNode> = {
  home: (
    <>
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
    </>
  ),
  items: (
    <>
      <rect x="3" y="4" width="7" height="7" rx="1.5" />
      <rect x="14" y="4" width="7" height="7" rx="1.5" />
      <rect x="3" y="13" width="7" height="7" rx="1.5" />
      <path d="M14 16.5h7M17.5 13v7" />
    </>
  ),
  sell: (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  invoices: (
    <>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9 8h6M9 12h6" />
    </>
  ),
  tables: (
    <>
      <rect x="4" y="5" width="16" height="4" rx="1" />
      <path d="M7 9v10M17 9v10M4 14h16" />
    </>
  ),
  more: (
    <>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </>
  ),
};

export default function BottomNav({
  rightItems,
  leftItems,
  fab,
}: {
  rightItems: NavItem[];
  leftItems: NavItem[];
  fab?: { href: string; label: string };
}) {
  const pathname = usePathname();
  const innerRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const isActive = (match: string[]) =>
    match.some((m) => (m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(m + "/")));

  useEffect(() => {
    const movePill = () => {
      const inner = innerRef.current;
      const pill = pillRef.current;
      if (!inner || !pill) return;
      const activeEl = inner.querySelector<HTMLElement>(".ck-nav-item.is-active");
      if (!activeEl) {
        pill.style.opacity = "0";
        return;
      }
      const navRect = inner.getBoundingClientRect();
      const btnRect = activeEl.getBoundingClientRect();
      const labelEl = activeEl.querySelector("span");
      const labelW = labelEl ? labelEl.getBoundingClientRect().width : 44;
      const pillW = Math.max(70, Math.min(btnRect.width - 4, Math.ceil(labelW + 30)));
      const pillH = 50;
      const x = btnRect.left - navRect.left + btnRect.width / 2 - pillW / 2;
      const y = btnRect.top - navRect.top + btnRect.height / 2 - pillH / 2;
      pill.style.opacity = "1";
      pill.style.width = `${pillW}px`;
      pill.style.height = `${pillH}px`;
      pill.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      pill.style.setProperty("--pill-color", activeEl.dataset.color || "#0b888f");
    };
    const raf = requestAnimationFrame(movePill);
    window.addEventListener("resize", movePill);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", movePill);
    };
  }, [pathname]);

  const fabActive = fab ? isActive([fab.href]) : false;
  const rCols = Math.max(1, rightItems.length);
  const lCols = Math.max(1, leftItems.length);
  const totalNoFab = Math.max(1, rightItems.length + leftItems.length);
  const gridStyle = fab
    ? rCols === 2 && lCols === 2
      ? undefined
      : { gridTemplateColumns: `repeat(${rCols}, 1fr) calc(var(--ck-fab-size) + 8px) repeat(${lCols}, 1fr)` }
    : { gridTemplateColumns: `repeat(${totalNoFab}, 1fr)` };

  const renderItem = (i: NavItem) => {
    const active = isActive(i.match);
    const navColor =
      i.icon === "home" || i.icon === "tables"
        ? "#0b888f"
        : i.icon === "items"
          ? "#04c297"
          : i.icon === "invoices"
            ? "#f59e0b"
            : "#a855f7";
    return (
      <Link
        key={i.href}
        href={i.href}
        data-color={navColor}
        style={{ "--nc": navColor } as React.CSSProperties}
        aria-current={active ? "page" : undefined}
        className={`ck-nav-item ${active ? "is-active" : ""}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {ICONS[i.icon]}
        </svg>
        <span>{i.label}</span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="التنقل"
      className="ck-bottom-nav print:hidden"
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${((e.clientX - rect.left) / rect.width) * 100}%`);
        e.currentTarget.style.setProperty("--my", `${((e.clientY - rect.top) / rect.height) * 100}%`);
      }}
    >
      <div ref={innerRef} className="ck-bottom-nav__inner" style={gridStyle}>
        <div className="ck-nav-spotlight" aria-hidden="true" />
        <div ref={pillRef} className="ck-nav-pill" aria-hidden="true" />
        {rightItems.map(renderItem)}
        {fab && (
          <div className="ck-nav-fab-slot">
            <Link
              href={fab.href}
              aria-current={fabActive ? "page" : undefined}
              aria-label={fab.label}
              className="ck-nav-fab"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {ICONS.sell}
              </svg>
              <span>{fab.label}</span>
            </Link>
          </div>
        )}
        {leftItems.map(renderItem)}
      </div>
    </nav>
  );
}
