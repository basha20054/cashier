"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import NoticesBell, { NoticeBanner, loadSeenNotices, saveSeenNotices, type BellItem } from "./NoticesBell";
import { OFFLINE_EVENT, getSyncQueue, type SyncItem } from "@/lib/offline-db";

type ServerNotice = { id: string; kind: "UPDATE" | "INFO" | "WARNING"; title: string; body: string; link: string | null; createdAt: string };

const TONE = { UPDATE: "update", INFO: "info", WARNING: "warning" } as const;
const CHECK_EVERY_MS = 2 * 60 * 1000;

/**
 * The bell on the website's header: the platform owner's messages, plus this browser's own alerts
 * (sales saved offline that the server refused, changes still waiting, the server not answering).
 */
export default function WebNoticesBell({ userKey }: { userKey: string }) {
  const [notices, setNotices] = useState<ServerNotice[]>([]);
  const [queue, setQueue] = useState<SyncItem[]>([]);
  const [online, setOnline] = useState(true);
  const [serverDown, setServerDown] = useState<string | null>(null);
  const [seen, setSeen] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : loadSeenNotices(userKey)));
  const [banner, setBanner] = useState<BellItem | null>(null);

  const loadNotices = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    try {
      const res = await fetch("/api/notices", { cache: "no-store" });
      if (res.status >= 500) {
        setServerDown((cur) => cur ?? new Date().toISOString());
        return;
      }
      setServerDown(null);
      if (!res.ok) return;
      const data = (await res.json()) as { notices?: ServerNotice[] };
      setNotices(data.notices ?? []);
    } catch {
      // No internet: keep what we have
    }
  }, []);

  const loadQueue = useCallback(async () => {
    try {
      setQueue(await getSyncQueue());
    } catch {
      setQueue([]);
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => {
      setOnline(navigator.onLine);
      void loadNotices();
      void loadQueue();
    }, 0);
    const id = window.setInterval(() => void loadNotices(), CHECK_EVERY_MS);
    const onNet = () => {
      setOnline(navigator.onLine);
      void loadNotices();
    };
    const onFocus = () => void loadNotices();
    const onQueue = () => void loadQueue();
    window.addEventListener("online", onNet);
    window.addEventListener("offline", onNet);
    window.addEventListener("focus", onFocus);
    window.addEventListener(OFFLINE_EVENT, onQueue);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener("online", onNet);
      window.removeEventListener("offline", onNet);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(OFFLINE_EVENT, onQueue);
    };
  }, [loadNotices, loadQueue]);

  const items = useMemo<BellItem[]>(() => {
    const list: BellItem[] = [];
    if (serverDown) {
      list.push({ id: `server-down:${serverDown.slice(0, 16)}`, tone: "error", title: "السيرفر ما بيرد حالياً", body: "شغلك محفوظ على هذا الجهاز، وبينبعث أول ما يرجع السيرفر.", at: serverDown, unread: true });
    }
    for (const q of queue.filter((x) => x.error)) {
      list.push({
        id: `sync-error:${q.id}:${q.error}`,
        tone: "error",
        title: q.kind === "QUICK_SALE" || q.kind === "TABLE_ORDER_PAY" || q.kind === "CHARGING_COMPLETE" ? "فاتورة ما انحفظت على السيرفر" : "حركة ما انحفظت على السيرفر",
        body: q.error,
        at: new Date(q.createdAt).toISOString(),
        unread: true,
      });
    }
    const waiting = queue.filter((x) => !x.error).length;
    if (waiting > 0 && !online) {
      list.push({ id: `waiting:${waiting}`, tone: "warning", title: `بدون إنترنت: ${waiting} حركة محفوظة على الجهاز`, body: "بتنبعث للسيرفر لحالها أول ما يرجع الإنترنت.", unread: false });
    }
    for (const n of notices) {
      list.push({ id: n.id, tone: TONE[n.kind], title: n.title, body: n.body || undefined, at: n.createdAt, link: n.link, unread: true });
    }
    return list.map((i) => ({ ...i, unread: i.unread && !seen.has(i.id) }));
  }, [notices, queue, online, serverDown, seen]);

  // A new update or warning from the platform owner is shown once at the top of the screen
  useEffect(() => {
    const next = items.find((i) => i.unread && (i.tone === "update" || i.tone === "warning") && !i.id.includes(":"));
    if (!next) return;
    let shown: string[] = [];
    try {
      shown = JSON.parse(sessionStorage.getItem("cashier_notice_banner") ?? "[]") as string[];
    } catch {
      shown = [];
    }
    if (shown.includes(next.id)) return;
    try {
      sessionStorage.setItem("cashier_notice_banner", JSON.stringify([...shown, next.id]));
    } catch {
      // ignore
    }
    const t = window.setTimeout(() => setBanner(next), 0);
    return () => window.clearTimeout(t);
  }, [items]);

  const markSeen = (ids: string[]) => {
    setSeen((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      saveSeenNotices(userKey, next);
      return next;
    });
  };

  return (
    <>
      <NoticesBell items={items} onSeen={markSeen} />
      {banner && <NoticeBanner item={banner} onClose={() => setBanner(null)} />}
    </>
  );
}
