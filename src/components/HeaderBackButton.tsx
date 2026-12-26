"use client";

import { usePathname, useRouter } from "next/navigation";

export default function HeaderBackButton() {
  const pathname = usePathname();
  const router = useRouter();

  if (!pathname || pathname === "/" || pathname === "/admin/users") {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (typeof window !== "undefined" && window.history.length > 1) {
          router.back();
        } else {
          router.push("/");
        }
      }}
      aria-label="رجوع"
      className="ck-header__icon-btn shrink-0"
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 18l6-6-6-6" />
      </svg>
    </button>
  );
}
