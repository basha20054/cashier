"use client";
import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_RGB, NavIcon, type NavIconId } from "./NavIcon";
import { useGlassNav } from "./useGlassNav";

export type NavItem = { href: string; label: string; icon: NavIconId; match: string[] };

type NavProps = {
  rightItems: NavItem[];
  leftItems: NavItem[];
  fab?: { href: string; label: string };
};

// Kept so the loading screen can show the same bar. Set in the browser only.
let lastNav: NavProps | null = null;
export const getLastNav = () => lastNav;

export default function BottomNav({ rightItems, leftItems, fab }: NavProps) {
  useEffect(() => {
    lastNav = { rightItems, leftItems, fab };
  }, [rightItems, leftItems, fab]);

  const pathname = usePathname();
  const innerRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const isActive = (match: string[]) =>
    match.some((m) => (m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(m + "/")));

  useGlassNav(innerRef, pillRef, [pathname, "web"]);

  // The sell tab sits in the middle of the bar
  const items: NavItem[] = [
    ...rightItems,
    ...(fab ? [{ ...fab, icon: "sell" as const, match: [fab.href] }] : []),
    ...leftItems,
  ];

  return (
    <nav aria-label="التنقل" className="ck-bottom-nav print:hidden">
      <div
        ref={innerRef}
        className="ck-bottom-nav__inner"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        <div ref={pillRef} className="ck-nav-pill" aria-hidden="true" />
        {items.map((i) => {
          const active = isActive(i.match);
          return (
            <Link
              key={i.href}
              href={i.href}
              data-tab={i.href}
              data-rgb={NAV_RGB[i.icon]}
              style={{ "--tab-rgb": NAV_RGB[i.icon] } as React.CSSProperties}
              aria-current={active ? "page" : undefined}
              className={`ck-nav-item ${active ? "is-active" : ""}`}
            >
              <NavIcon id={i.icon} />
              <span>{i.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
