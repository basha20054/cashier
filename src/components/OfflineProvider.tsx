"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { tDict, type Lang } from "@/lib/i18n";
import {
  getSyncQueue,
  markOfflineInvoiceSynced,
  markSyncItemError,
  OFFLINE_EVENT,
  removeSyncItem,
  type SyncItem,
} from "@/lib/offline-db";

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export default function OfflineProvider({ warmRoutes, lang = "ar" }: { warmRoutes: string[]; lang?: Lang }) {
  const t = tDict(lang);
  const router = useRouter();
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [queue, setQueue] = useState<SyncItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [justSynced, setJustSynced] = useState(0);
  const syncingRef = useRef(false);

  const refreshQueue = useCallback(async () => {
    const items = await getSyncQueue();
    setQueue(items);
    return items;
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingRef.current || !navigator.onLine) return;
    const items = await getSyncQueue();
    if (items.length === 0) return;

    syncingRef.current = true;
    setSyncing(true);
    let syncedCount = 0;

    try {
      for (const item of items) {
        if (!navigator.onLine) break;
        try {
          const controller = new AbortController();
          const abortTimer = setTimeout(() => controller.abort(), 7000);
          const res = await fetch("/api/sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: item.id, kind: item.kind, payload: item.payload }),
            signal: controller.signal,
          });
          clearTimeout(abortTimer);
          if (res.status === 401) break;
          const json = (await res.json()) as { ok?: boolean; invoiceId?: string; error?: string };
          if (res.ok && json.ok) {
            await removeSyncItem(item.id);
            if (
              (item.kind === "QUICK_SALE" ||
                item.kind === "TABLE_ORDER_PAY" ||
                item.kind === "DEBT_ADD" ||
                item.kind === "DEBT_PAY" ||
                item.kind === "CHARGING_COMPLETE") &&
              json.invoiceId
            ) {
              await markOfflineInvoiceSynced(item.id, json.invoiceId);
            }
            syncedCount++;
          } else {
            await markSyncItemError(item.id, json.error ?? "تعذّر المزامنة");
          }
        } catch {
          break;
        }
      }
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      await refreshQueue();
      if (syncedCount > 0) {
        setJustSynced(syncedCount);
        router.refresh();
        setTimeout(() => setJustSynced(0), 4000);
      }
    }
  }, [refreshQueue, router]);

  useEffect(() => {
    let active = true;
    getSyncQueue().then((items) => {
      if (active) setQueue(items);
    });

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    let warmTimer: ReturnType<typeof setTimeout> | undefined;
    if (navigator.onLine && !sessionStorage.getItem("ck_sw_warmed")) {
      sessionStorage.setItem("ck_sw_warmed", "1");
      // Defer and stagger route warming so it never competes with active user requests
      warmTimer = setTimeout(async () => {
        for (const r of warmRoutes) {
          if (!active || !navigator.onLine) break;
          await fetch(r, { credentials: "same-origin" }).catch(() => {});
        }
      }, 2500);
    }

    const onOnline = () => {
      syncNow();
    };
    const onQueueChange = () => {
      getSyncQueue().then((items) => {
        if (active) setQueue(items);
      });
    };

    window.addEventListener("online", onOnline);
    window.addEventListener(OFFLINE_EVENT, onQueueChange);

    Promise.resolve().then(() => {
      if (active && navigator.onLine) syncNow();
    });

    const timer = setInterval(() => {
      if (navigator.onLine) syncNow();
    }, 20000);

    return () => {
      active = false;
      if (warmTimer) clearTimeout(warmTimer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener(OFFLINE_EVENT, onQueueChange);
      clearInterval(timer);
    };
  }, [syncNow, warmRoutes]);

  if (online && !syncing && queue.length === 0 && justSynced === 0) {
    return null;
  }

  return (
    <div className="ck-container mt-3 print:hidden">
      {!online && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#ffd5a8] bg-[#fff3e4] px-3 py-2 text-xs font-bold text-[#7a4212]">
          <span>{t.offlineBanner}</span>
          {queue.length > 0 && (
            <span className="rounded-full bg-[#e87744] px-2 py-0.5 text-[11px] text-white">
              {queue.length} {t.waitingNet}
            </span>
          )}
        </div>
      )}

      {online && syncing && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#a9e5d7] bg-[#e8faf5] px-3 py-2 text-xs font-bold text-[#0a6c78]">
          <span>{t.syncingNow} ({queue.length})</span>
        </div>
      )}

      {online && !syncing && queue.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#ffc7ad] bg-[#fff0ea] px-3 py-2 text-xs font-bold text-[#c95224]">
          <span>
            {t.pendingSync} ({queue.length})
            {queue[0]?.error ? ` · ${queue[0].error}` : ""}
          </span>
          <button
            type="button"
            onClick={syncNow}
            className="rounded-lg bg-[#0b888f] px-2.5 py-1 text-[11px] font-bold text-white"
          >
            {t.syncNowBtn}
          </button>
        </div>
      )}

      {online && !syncing && queue.length === 0 && justSynced > 0 && (
        <div className="rounded-xl border border-[#c4e2d0] bg-[#e0f5ec] px-3 py-2 text-xs font-bold text-[#1c8a5f]">
          {t.syncedOk} ({justSynced})
        </div>
      )}
    </div>
  );
}
