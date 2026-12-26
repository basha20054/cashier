"use client";
import { usePathname } from "next/navigation";
import BottomNav, { getLastNav } from "./BottomNav";

/** Shown the moment a link is pressed, until the server sends the page. */
export default function PageLoading() {
  const pathname = usePathname();
  const nav = getLastNav();
  // First visit, sign-in and admin pages have no bottom bar
  if (!nav || pathname === "/login" || pathname === "/trial") return <div className="min-h-dvh" />;

  return (
    <div className="ck-glass flex min-h-dvh flex-col" aria-busy="true">
      <div className="ck-glass__glow" aria-hidden="true"><i /><i /></div>
      <header className="ck-header">
        <div className="ck-container">
          <div className="ck-header__top">
            <div className="flex items-center gap-2.5">
              <span className="ck-skel size-10" />
              <span className="ck-skel h-6 w-32" />
            </div>
            <span className="ck-skel h-9 w-24" />
          </div>
        </div>
      </header>
      <main className="ck-container flex flex-1 flex-col gap-4 pt-4">
        <div className="ck-skel ck-skel--card h-24" />
        <div className="ck-skel ck-skel--card h-40" />
        <div className="ck-skel ck-skel--card h-24" />
      </main>
      <BottomNav {...nav} />
    </div>
  );
}
