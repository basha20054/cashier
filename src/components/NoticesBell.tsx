"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * The bell in the header of every screen, on the website and in the app. It lists the platform
 * owner's messages (a new version to download, news) and this device's own alerts (a sale or other
 * change the server refused, the server not answering). Only React is used here, so the phone app
 * and the website share it.
 */
export type BellTone = "update" | "info" | "warning" | "error";
export type BellItem = {
  id: string;
  tone: BellTone;
  title: string;
  body?: string;
  /** ISO date */
  at?: string;
  link?: string | null;
  unread: boolean;
};

const TONE_LABEL: Record<BellTone, string> = {
  update: "تحديث",
  info: "رسالة",
  warning: "تنبيه",
  error: "خطأ",
};

function when(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function NoticesBell({
  items,
  onSeen,
  className = "",
}: {
  items: BellItem[];
  /** Called with the ids that were unread when the person opened the list */
  onSeen?: (ids: string[]) => void;
  className?: string;
}) {
  const unread = items.filter((i) => i.unread).length;
  const hasError = items.some((i) => i.unread && (i.tone === "error" || i.tone === "warning"));
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 72, left: 12, arrowLeft: 28 });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const closeTimer = useRef<number | null>(null);

  const computePos = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const panelW = Math.min(336, window.innerWidth - 24);
    const center = r.left + r.width / 2;
    const left = Math.max(12, Math.min(Math.round(center - panelW / 2), window.innerWidth - panelW - 12));
    setPos({ top: Math.round(r.bottom + 12), left, arrowLeft: Math.max(20, Math.min(Math.round(center - left), panelW - 20)) });
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMounted(false), 260);
  }, []);

  // The latest list and callback, for the "show" button on the banner (an event from outside)
  const latest = useRef({ items, onSeen });
  useEffect(() => {
    latest.current = { items, onSeen };
  }, [items, onSeen]);

  const openPanel = useCallback(() => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    computePos();
    setMounted(true);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => setOpen(true)));
    const ids = latest.current.items.filter((i) => i.unread).map((i) => i.id);
    if (ids.length > 0) latest.current.onSeen?.(ids);
  }, [computePos]);

  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", computePos);
    window.addEventListener("scroll", computePos, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", computePos);
      window.removeEventListener("scroll", computePos, true);
    };
  }, [mounted, close, computePos]);

  useEffect(() => {
    const onOpen = () => openPanel();
    window.addEventListener("cashier:open-notices", onOpen);
    return () => window.removeEventListener("cashier:open-notices", onOpen);
  }, [openPanel]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => (open ? close() : openPanel())}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={unread > 0 ? `الإشعارات (${unread} جديد)` : "الإشعارات"}
        className={`ck-bell-btn shrink-0${open ? " is-open" : ""} ${className}`}
        title="الإشعارات"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && <span className={`ck-bell-btn__badge ck-num${hasError ? " ck-bell-btn__badge--error" : ""}`}>{unread > 9 ? "9+" : unread}</span>}
      </button>

      {mounted &&
        createPortal(
          <>
            <div className={`ck-notif-backdrop${open ? " is-open" : ""}`} onClick={close} aria-hidden="true" />
            <div
              role="dialog"
              aria-label="الإشعارات"
              className={`ck-notif-panel${open ? " is-open" : ""}`}
              style={{ top: pos.top, left: pos.left, transformOrigin: `${pos.arrowLeft}px top` }}
            >
              <span className="ck-notif-panel__arrow" style={{ left: pos.arrowLeft }} aria-hidden="true" />
              <div className="ck-notif-panel__head">
                <b className="ck-notif-panel__title">الإشعارات</b>
                <button type="button" onClick={close} aria-label="إغلاق الإشعارات" className="ck-notif-panel__close">
                  ×
                </button>
              </div>
              <div className="ck-notif-panel__list">
                {items.length === 0 ? (
                  <div className="ck-notif-empty">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    <span>ما في إشعارات. كل شي تمام.</span>
                  </div>
                ) : (
                  items.map((item) => {
                    const inner = (
                      <>
                        <span className={`ck-notif-item__dot ck-notif-item__dot--${item.tone}`} aria-hidden="true" />
                        <div className="ck-notif-item__text">
                          <div className="ck-notif-item__title">
                            <span className={`ck-notif-tag ck-notif-tag--${item.tone}`}>{TONE_LABEL[item.tone]}</span>
                            {item.title}
                          </div>
                          {item.body && <div className="ck-notif-item__body">{item.body}</div>}
                          {item.at && (
                            <div className="ck-notif-item__time" dir="ltr">
                              {when(item.at)}
                            </div>
                          )}
                        </div>
                        {item.link && <span className="ck-notif-item__go">فتح</span>}
                      </>
                    );
                    const cls = `ck-notif-item ck-notif-item--${item.tone}${item.unread ? " is-unread" : ""}`;
                    return item.link ? (
                      <a key={item.id} href={item.link} target="_blank" rel="noreferrer" className={cls} onClick={close}>
                        {inner}
                      </a>
                    ) : (
                      <div key={item.id} className={cls}>
                        {inner}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>,
          document.body,
        )}
    </>
  );
}

/** Which of the platform owner's messages this device has already shown, kept per account */
export function loadSeenNotices(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(`cashier_notices_seen:${key}`);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function saveSeenNotices(key: string, ids: Set<string>): void {
  try {
    localStorage.setItem(`cashier_notices_seen:${key}`, JSON.stringify([...ids].slice(-200)));
  } catch {
    // ignore storage errors
  }
}

/** A new message, shown once at the top of the screen; "عرض" opens the bell or the message's link */
export function NoticeBanner({ item, onClose }: { item: BellItem; onClose: () => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div role="status" className={`ck-notice-banner${item.tone === "error" ? " ck-notice-banner--error" : ""}`}>
      <span className={`ck-notif-item__dot ck-notif-item__dot--${item.tone}`} aria-hidden="true" style={{ marginTop: 0 }} />
      <div className="ck-notice-banner__text">
        <div className="ck-notice-banner__title">{item.title}</div>
        {item.body && <div className="ck-notice-banner__body">{item.body}</div>}
      </div>
      {item.link ? (
        <a href={item.link} target="_blank" rel="noreferrer" className="ck-notice-banner__btn" onClick={onClose}>
          {item.tone === "update" ? "نزّل التحديث" : "فتح"}
        </a>
      ) : (
        <button
          type="button"
          className="ck-notice-banner__btn"
          onClick={() => {
            onClose();
            window.dispatchEvent(new Event("cashier:open-notices"));
          }}
        >
          عرض
        </button>
      )}
      <button type="button" className="ck-notice-banner__x" aria-label="إغلاق" onClick={onClose}>
        ×
      </button>
    </div>,
    document.body,
  );
}
