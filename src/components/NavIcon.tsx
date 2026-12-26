import React from "react";

/** Icons of the bottom bar, shared by the website and the mobile app.
 *  The class names on the parts are what app-shared.css animates. */
export type NavIconId = "home" | "items" | "sell" | "invoices" | "tables" | "more";

/** Glow colour of each tab, as "r, g, b" */
export const NAV_RGB: Record<NavIconId, string> = {
  home: "34, 211, 238",
  tables: "34, 211, 238",
  items: "16, 185, 129",
  sell: "255, 122, 80",
  invoices: "245, 158, 11",
  more: "168, 85, 247",
};

const PARTS: Record<NavIconId, React.ReactNode> = {
  home: (
    <>
      <path className="ni-base" d="M5 10v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V10" />
      <path className="ni-door ni-fill" d="M10 21v-6a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v6" />
      <path className="ni-roof" d="M2.5 11.5L12 3l9.5 8.5" />
    </>
  ),
  items: (
    <>
      <rect className="ni-cell ni-cell-1 ni-fill" x="3" y="3" width="7.5" height="7.5" rx="1.8" />
      <rect className="ni-cell ni-cell-2 ni-fill" x="13.5" y="3" width="7.5" height="7.5" rx="1.8" />
      <rect className="ni-cell ni-cell-3 ni-fill" x="3" y="13.5" width="7.5" height="7.5" rx="1.8" />
      <path className="ni-cell ni-cell-4" d="M13.5 17.25h7.5M17.25 13.5V21" />
    </>
  ),
  sell: (
    <>
      <circle className="ni-ring ni-fill" cx="12" cy="12" r="9" />
      <path className="ni-plus" d="M12 8v8M8 12h8" />
    </>
  ),
  invoices: (
    <g className="ni-paper">
      <path className="ni-fill" d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path className="ni-line ni-line-1" d="M9 8h6" />
      <path className="ni-line ni-line-2" d="M9 12h6" />
    </g>
  ),
  tables: (
    <>
      <rect className="ni-top ni-fill" x="3" y="6" width="18" height="4" rx="1.2" />
      <path className="ni-legs" d="M6.5 10v9M17.5 10v9M6.5 14.5h11" />
    </>
  ),
  more: (
    <>
      <path className="ni-bar ni-bar-1" d="M4 7h16" />
      <path className="ni-bar ni-bar-2" d="M4 12h16" />
      <path className="ni-bar ni-bar-3" d="M4 17h16" />
    </>
  ),
};

export function NavIcon({ id }: { id: NavIconId }) {
  return (
    <svg
      className={`ni ni--${id}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PARTS[id]}
    </svg>
  );
}
