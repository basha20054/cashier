import React, { useEffect, useRef, useState } from "react";
import MethodIcon from "../src/components/MethodIcon";
import { NAV_RGB, NavIcon, type NavIconId } from "../src/components/NavIcon";
import { useGlassNav } from "../src/components/useGlassNav";
import {
  BUSINESS_OPTIONS,
  type AccountBackupPayload,
  type LocalAccount,
  type LocalDB,
  type MobileSnapshot,
  type ServerNotice,
  type PaymentMethod,
  type PaymentProviderId,
} from "./types";
import {
  API_BASE,
  applyDebt,
  canSend,
  formatMoney,
  getLocalSubscriptionStatus,
  getNextInvoiceNumber,
  loadDB,
  mergeSnapshotIntoDB,
  mergeSnapshotSafely,
  syncBody,
  newId,
  saveDB,
  todayYmd,
} from "./store";
import { AnimatedSplash } from "./components/SharedUI";
import { BiometricLockScreen, PostLoginSetupSheet } from "./components/SecurityPrompts";
import { UserAccountMenu } from "./components/UserAccountMenu";
import {
  checkBiometric,
  getBiometricAccountId,
  getPermissionStatus,
  isBiometricEnabled,
  wasBiometricAsked,
  werePermissionsAsked,
  type BiometryType,
  type PermissionStatus,
} from "./deviceSecurity";
import {
  CURRENT_APP_BUILD,
  buildRotatingMessages,
  getNotifiedUpdateBuild,
  loadTrackedReceipts,
  saveTrackedReceipts,
  scheduleDeviceReminders,
  setNotifiedUpdateBuild,
  showDeviceNotification,
} from "./appVersion";
import { AuthView } from "./views/AuthView";
import { MarketerDemoView } from "./views/MarketerDemoView";
import { SubscriptionModal } from "./views/SubscriptionModal";
import { seedMarketerDemoIntoDB } from "./marketerDemo";
import { forgetMarketerOffline } from "./marketerOffline";
import NoticesBell, { NoticeBanner, loadSeenNotices, saveSeenNotices, type BellItem } from "../src/components/NoticesBell";
import TablesView from "./views/TablesView";
import SellView from "./views/SellView";
import DebtChargingView from "./views/DebtChargingView";
import ReportsView from "./views/ReportsView";
import InvoicesView from "./views/InvoicesView";
import MyInvoicesView from "./views/MyInvoicesView";
import { MenuView, MoreView, PurchasesView } from "./views/MenuPurchasesMoreView";

type Tab = "home" | "menu" | "sell" | "debts" | "invoices" | "purchases" | "reports" | "more";

const SELLER_TABS: readonly Tab[] = ["home", "sell", "invoices", "more"];
const ROLE_CHECK_MS = 2 * 60 * 1000;
/** How often an open app sends its changes and takes the other phones' sales */
const SYNC_EVERY_MS = 30 * 1000;
/** How often the timer takes the shop's full data when nothing else asked for it */
const PULL_EVERY_MS = 2 * 60 * 1000;

/** Lets the tile light up for a moment before its screen opens */
const TILE_FLASH_MS = 170;

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const [db, setDb] = useState<LocalDB>(() => loadDB());
  const [wantedTab, setTab] = useState<Tab>("home");
  // Set by the platform admin per account: a manager sees everything, a seller only sells
  const isSeller = db.accounts.find((a) => a.id === db.activeAccountId)?.role === "WAITER";
  const tab = isSeller && !SELLER_TABS.includes(wantedTab) ? "home" : wantedTab;
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [moreNotice, setMoreNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [showSubModal, setShowSubModal] = useState(false);
  const [showMarketerPicker, setShowMarketerPicker] = useState(false);
  const [updateBanner, setUpdateBanner] = useState<{ version: string; title: string; message: string; url: string } | null>(null);
  const [receiptAlert, setReceiptAlert] = useState<{ status: "APPROVED" | "REJECTED"; text: string } | null>(null);
  const [bioInfo, setBioInfo] = useState<{ checked: boolean; available: boolean; biometryType: BiometryType }>({
    checked: false,
    available: false,
    biometryType: "NONE",
  });
  const [bioUnlocked, setBioUnlocked] = useState<boolean>(() => !isBiometricEnabled());
  const [setupPrompt, setSetupPrompt] = useState<{
    accountId: string;
    initialStep: "PERMISSIONS" | "BIOMETRIC";
    perms: PermissionStatus;
    showBiometricStep: boolean;
  } | null>(null);
  const [reminderTick, setReminderTick] = useState(0);
  const [seenNotices, setSeenNotices] = useState<Set<string>>(() => new Set());
  const [noticeBanner, setNoticeBanner] = useState<BellItem | null>(null);
  const bannerShownRef = useRef<Set<string>>(new Set());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const syncingRef = useRef(false);
  const lastPullRef = useRef(0);
  const navInnerRef = useRef<HTMLDivElement | null>(null);
  const navPillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useGlassNav(navInnerRef, navPillRef, [tab, db.activeAccountId]);

  const openTile = (tile: HTMLElement, next: Tab) => {
    tile.classList.add("is-lit");
    window.setTimeout(() => setTab((cur) => (cur === "home" ? next : cur)), TILE_FLASH_MS);
  };

  const updateDb = (updater: (prev: LocalDB) => LocalDB) => {
    setDb((prev) => {
      let next = updater(prev);
      // The marketer's demo never syncs, so its changes are dropped instead of piling up on the phone
      const pending = next.pendingSync ?? [];
      if (pending.length > 0) {
        const demoIds = new Set(next.accounts.filter((a) => a.isMarketer).map((a) => a.id));
        if (demoIds.size > 0 && pending.some((q) => demoIds.has(q.accountId))) {
          next = { ...next, pendingSync: pending.filter((q) => !demoIds.has(q.accountId)) };
        }
      }
      saveDB(next);
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.lang = "ar";
    document.documentElement.dir = "rtl";
  }, []);

  useEffect(() => {
    let active = true;
    void checkBiometric().then((res) => {
      if (!active) return;
      setBioInfo({ checked: true, available: res.available, biometryType: res.biometryType });
      if (!res.available) {
        setBioUnlocked(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const triggerPostLoginSetup = (accountId: string) => {
    void (async () => {
      const [perms, bio] = await Promise.all([getPermissionStatus(), checkBiometric()]);
      setBioInfo({ checked: true, available: bio.available, biometryType: bio.biometryType });
      const needsPerms = (!perms.camera || !perms.notifications) && !werePermissionsAsked();
      const needsBio = bio.available && !isBiometricEnabled() && !wasBiometricAsked();
      if (needsPerms || needsBio) {
        setSetupPrompt({
          accountId,
          initialStep: needsPerms ? "PERMISSIONS" : "BIOMETRIC",
          perms,
          showBiometricStep: needsBio,
        });
      }
    })();
  };

  useEffect(() => {
    const acc = db.accounts.find((a) => a.id === db.activeAccountId) ?? null;
    const isLoggedIn = Boolean(acc && db.authToken);
    const ymd = todayYmd();
    const accInvs = acc ? db.invoices.filter((i) => i.accountId === acc.id && i.createdAt.slice(0, 10) === ymd) : [];
    const salesCents = accInvs.filter((i) => i.method !== "DEBT").reduce((s, i) => s + i.totalCents, 0);
    const debtCents = acc
      ? db.debtors.filter((d) => d.accountId === acc.id).reduce((s, d) => s + (d.balanceCents < 0 ? Math.abs(d.balanceCents) : 0), 0)
      : 0;
    const salesText = acc ? formatMoney(salesCents, acc.currency) : "";
    const debtText = acc ? formatMoney(debtCents, acc.currency) : "";

    const messages = buildRotatingMessages({
      loggedIn: isLoggedIn,
      shopName: acc?.shopName ?? "كاشير",
      salesText,
      invoicesCount: accInvs.length,
      debtText,
    });

    scheduleDeviceReminders(messages, {
      loggedIn: isLoggedIn,
      shopName: acc?.shopName ?? "كاشير",
      salesText,
      invoicesCount: accInvs.length,
      debtText,
    });

    let msgIdx = 0;
    const timer = window.setInterval(() => {
      const m = messages[msgIdx % messages.length];
      msgIdx += 1;
      showDeviceNotification(m.title, m.body, 4000 + (msgIdx % 8));
    }, 30 * 60 * 1000);

    return () => window.clearInterval(timer);
  }, [db.activeAccountId, db.authToken, db.accounts, db.invoices, db.debtors, reminderTick]);

  // Check for newly published app updates whenever online
  useEffect(() => {
    let cancelled = false;
    const checkUpdate = async () => {
      if (cancelled || (typeof navigator !== "undefined" && !navigator.onLine)) return;
      try {
        const res = await fetch(`${API_BASE}/api/mobile/version`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          version?: string;
          build?: number;
          title?: string;
          message?: string;
          url?: string;
        } | null;
        if (!data || typeof data.build !== "number" || data.build <= CURRENT_APP_BUILD) return;
        if (cancelled) return;
        const title = data.title || "تحديث جديد لتطبيق كاشير";
        const message = data.message || "تم نشر تعديلات جديدة للتطبيق.";
        const version = data.version || String(data.build);
        const url = data.url || API_BASE;
        setUpdateBanner({ version, title, message, url });
        if (getNotifiedUpdateBuild() < data.build) {
          setNotifiedUpdateBuild(data.build);
          showDeviceNotification(title, `${message} (الإصدار ${version})`, 9001);
        }
      } catch {
        // Offline or unreachable — retry next time online
      }
    };
    void checkUpdate();
    const onOnline = () => void checkUpdate();
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onOnline);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onOnline);
    };
  }, []);

  // Poll status of any payment receipts submitted from this device (works before and after login)
  useEffect(() => {
    let cancelled = false;
    let busy = false;
    const checkReceipts = async () => {
      if (busy || cancelled || (typeof navigator !== "undefined" && !navigator.onLine)) return;
      const list = loadTrackedReceipts();
      const pending = list.filter((r) => !r.notified);
      if (pending.length === 0) return;
      busy = true;
      try {
        const ids = pending.map((r) => r.id).join(",");
        const res = await fetch(`${API_BASE}/api/mobile/subscription/receipt?ids=${encodeURIComponent(ids)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          statuses?: { id: string; status: string; plan: string; billingCycle: string; shopName: string }[];
        } | null;
        if (!data?.statuses || cancelled) return;

        let changed = false;
        let sawApproved = false;
        const nextList = list.map((item) => {
          const remote = data.statuses!.find((s) => s.id === item.id);
          if (!remote || remote.status === "PENDING" || item.notified) return item;
          changed = true;
          const approved = remote.status === "APPROVED";
          if (approved) sawApproved = true;
          const planLbl = remote.plan === "PRO" ? "الباقة المتقدمة" : "الباقة الأساسية";
          const cycleLbl = remote.billingCycle === "YEARLY" ? "سنوي" : "شهري";
          const title = approved ? "تم قبول إيصال الدفع ✅" : "تم رفض إيصال الدفع";
          const body = approved
            ? `تم قبول إيصال (${planLbl} · ${cycleLbl}) وتفعيل اشتراكك بنجاح!`
            : `تعذر قبول إيصال (${planLbl} · ${cycleLbl}). تواصل مع الإدارة عبر واتساب للمراجعة.`;
          showDeviceNotification(title, body, 8000 + Math.floor(Math.random() * 900));
          setReceiptAlert({ status: approved ? "APPROVED" : "REJECTED", text: body });
          return { ...item, status: (approved ? "APPROVED" : "REJECTED") as "APPROVED" | "REJECTED", notified: true };
        });

        if (changed) {
          saveTrackedReceipts(nextList);
          const token = loadDB().authToken;
          if (sawApproved && token) {
            const pullRes = await fetch(`${API_BASE}/api/mobile/pull`, {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (pullRes.ok) {
              const pData = (await pullRes.json().catch(() => null)) as {
                account?: LocalAccount;
                snapshot?: MobileSnapshot;
              } | null;
              if (!cancelled && pData?.account && pData?.snapshot) {
                updateDb((prev) => mergeSnapshotSafely(prev, pData.account!, pData.snapshot!));
              }
            }
          }
        }
      } catch {
        // Offline — retry on next tick or online event
      } finally {
        busy = false;
      }
    };

    void checkReceipts();
    const id = window.setInterval(() => void checkReceipts(), 60_000);
    const onCheck = () => void checkReceipts();
    window.addEventListener("online", onCheck);
    window.addEventListener("focus", onCheck);
    document.addEventListener("visibilitychange", onCheck);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener("online", onCheck);
      window.removeEventListener("focus", onCheck);
      document.removeEventListener("visibilitychange", onCheck);
    };
  }, []);

  // Sends this phone's waiting changes one by one, then takes the shop's latest data (every
  // seller's sales included). Runs at once, when the internet comes back, when the app is opened
  // again, and every 30 seconds while it is open, because phones do not always report the
  // internet coming back.
  useEffect(() => {
    const token = db.authToken;
    const activeId = db.activeAccountId;
    if (!token || !activeId) return;

    // True once another account signed in or this one signed out while a round was running
    const stale = () => {
      const d = loadDB();
      return d.activeAccountId !== activeId || d.authToken !== token;
    };
    const signOut = (msg: string) => {
      setAuthNotice(msg);
      updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
    };

    const runSyncAndPull = async (force = true) => {
      if (syncingRef.current || stale()) return;
      if (typeof document !== "undefined" && document.hidden) return;
      syncingRef.current = true;
      let sentIds = new Set<string>();
      try {
        const current = loadDB();
        const me = current.accounts.find((a) => a.id === activeId);
        // Marketer demo accounts stay 100% local and never sync to server.
        if (!me || me.isMarketer) return;
        const queue = (current.pendingSync ?? []).filter((q) => canSend(q, me));
        sentIds = new Set(queue.map((q) => q.id));
        let keepWaiting = false;

        for (const item of queue) {
          let res: Response;
          try {
            res = await fetch(`${API_BASE}/api/mobile/sync`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify(syncBody(item)),
            });
          } catch {
            return; // No internet: everything stays queued for the next try
          }
          if (res.status === 401 || res.status === 403) {
            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            if (!stale()) signOut(errData.error || "تم إيقاف الحساب أو انتهت صلاحيته.");
            return;
          }
          if (res.ok) {
            // Each change leaves the queue as soon as the server has it, so nothing is sent twice
            // and changes made meanwhile are never overwritten
            updateDb((prev) => ({ ...prev, pendingSync: (prev.pendingSync ?? []).filter((q) => q.id !== item.id) }));
            continue;
          }
          if (res.status === 402) {
            keepWaiting = true; // Read-only subscription: the sale waits for the renewal
            continue;
          }
          if ([400, 404, 409, 410, 413, 422].includes(res.status)) {
            // The server will never accept this one (bad or outdated data). Keeping it would block
            // every later change and the shop's new data, so it is set aside and shown to the user.
            const errData = (await res.json().catch(() => ({}))) as { error?: string };
            const error = errData.error || `رفض السيرفر هذه الحركة (${res.status})`;
            updateDb((prev) => ({
              ...prev,
              pendingSync: (prev.pendingSync ?? []).filter((q) => q.id !== item.id),
              syncFailures: [{ id: item.id, kind: item.kind, error, at: new Date().toISOString() }, ...(prev.syncFailures ?? [])].slice(0, 20),
            }));
            setMoreNotice({ type: "error", text: `حركة ما انحفظت على السيرفر: ${error}` });
            continue;
          }
          // Server busy or down (5xx, 429): try again on the next round, in the same order
          const status = res.status;
          updateDb((prev) => ({ ...prev, lastSyncError: prev.lastSyncError ?? { at: new Date().toISOString(), message: `السيرفر ما قبل الحركات (${status})` } }));
          return;
        }

        if (stale() || keepWaiting) return;
        // The shop's full data is taken at most every 2 minutes on the timer (it can be large),
        // and at once after sending changes, opening the app or getting the internet back
        if (!force && queue.length === 0 && Date.now() - lastPullRef.current < PULL_EVERY_MS) return;
        lastPullRef.current = Date.now();

        const pullRes = await fetch(`${API_BASE}/api/mobile/pull`, { headers: { Authorization: `Bearer ${token}` } });
        if (pullRes.status === 401 || pullRes.status === 403) {
          const errData = (await pullRes.json().catch(() => ({}))) as { error?: string };
          if (!stale()) signOut(errData.error || "تم إيقاف الحساب أو انتهت صلاحيته.");
          return;
        }
        if (!pullRes.ok) {
          if (pullRes.status >= 500) {
            updateDb((prev) => ({ ...prev, lastSyncError: prev.lastSyncError ?? { at: new Date().toISOString(), message: `السيرفر ما رد (${pullRes.status})` } }));
          }
          return;
        }
        const data = (await pullRes.json().catch(() => ({}))) as { account?: LocalAccount; snapshot?: MobileSnapshot; notices?: ServerNotice[] };
        if (stale() || !data.account || !data.snapshot) return;
        updateDb((prev) => {
          // A change made while the data was on its way is not in it yet: merge on the next round
          const stillMine = (prev.pendingSync ?? []).some((q) => canSend(q, prev.accounts.find((a) => a.id === activeId)));
          if (stillMine || prev.activeAccountId !== activeId) return prev;
          return {
            ...mergeSnapshotIntoDB(prev, data.account!, data.snapshot!),
            lastSyncAt: new Date().toISOString(),
            lastSyncError: null,
            ...(data.notices ? { notices: data.notices } : {}),
          };
        });
      } catch {
        // Offline or transient network error; keep working locally
      } finally {
        syncingRef.current = false;
        // A change made during this round goes out right away instead of waiting for the timer
        const d = loadDB();
        const me = d.accounts.find((a) => a.id === activeId);
        if (!stale() && (d.pendingSync ?? []).some((q) => canSend(q, me) && !sentIds.has(q.id))) {
          window.setTimeout(() => void runSyncAndPull(), 300);
        }
      }
    };

    void runSyncAndPull();
    const onWake = () => void runSyncAndPull();
    const id = window.setInterval(() => void runSyncAndPull(false), SYNC_EVERY_MS);
    window.addEventListener("online", onWake);
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", onWake);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [db.activeAccountId, db.authToken, db.pendingSync?.length]);

  // The admin can change a person's role or stop them at any time, so ask now and then
  useEffect(() => {
    const token = db.authToken;
    const activeId = db.activeAccountId;
    if (!token || !activeId) return;
    let cancelled = false;
    let busy = false;

    const get = async (query: string) => {
      const res = await fetch(`${API_BASE}/api/mobile/pull${query}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = (await res.json().catch(() => ({}))) as {
        account?: LocalAccount;
        snapshot?: MobileSnapshot;
        notices?: ServerNotice[];
        error?: string;
      };
      return { status: res.status, ...data };
    };
    const check = async () => {
      if (busy || cancelled || document.hidden || !navigator.onLine) return;
      busy = true;
      try {
        const light = await get("?only=account");
        if (cancelled) return;
        if (light.status === 401) {
          // A stopped marketer must not keep opening the demo offline either
          if (loadDB().accounts.find((a) => a.id === activeId)?.isMarketer) forgetMarketerOffline();
          setAuthNotice(light.error || "تم إيقاف الحساب أو انتهت صلاحيته.");
          updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
          return;
        }
        const mine = loadDB().accounts.find((a) => a.id === activeId);
        // The platform owner's messages come with this check, for the bell
        if (light.notices && !mine?.isMarketer && JSON.stringify(light.notices) !== JSON.stringify(loadDB().notices ?? [])) {
          const notices = light.notices;
          updateDb((prev) => (prev.activeAccountId === activeId ? { ...prev, notices } : prev));
        }
        if (mine?.isMarketer) {
          if (light.account) {
            const nextCanAdmin = light.account.marketerCanAdmin;
            const nextCanStaff = light.account.marketerCanStaff;
            const nextName = light.account.ownerName;
            if (
              nextCanAdmin !== mine.marketerCanAdmin ||
              nextCanStaff !== mine.marketerCanStaff ||
              (nextName && nextName !== mine.ownerName)
            ) {
              updateDb((prev) => ({
                ...prev,
                accounts: prev.accounts.map((a) =>
                  a.id === activeId
                    ? {
                        ...a,
                        ...(nextName ? { ownerName: nextName } : {}),
                        marketerCanAdmin: nextCanAdmin ?? a.marketerCanAdmin,
                        marketerCanStaff: nextCanStaff ?? a.marketerCanStaff,
                      }
                    : a,
                ),
              }));
            }
          }
          return;
        }
        if (!light.account || !mine || (light.account.role ?? "ADMIN") === (mine.role ?? "ADMIN")) return;
        const full = await get("");
        if (cancelled || !full.account || !full.snapshot) return;
        updateDb((prev) => mergeSnapshotSafely(prev, full.account!, full.snapshot!));
      } catch {
        // Offline: keep working and ask again later
      } finally {
        busy = false;
      }
    };

    const first = window.setTimeout(() => void check(), 1500);
    const id = window.setInterval(() => void check(), ROLE_CHECK_MS);
    const onShow = () => void check();
    window.addEventListener("focus", onShow);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      cancelled = true;
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener("focus", onShow);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [db.activeAccountId, db.authToken]);

  // Which bell items this person has already seen, kept per person on this phone
  const seenKey = (() => {
    const a = db.accounts.find((x) => x.id === db.activeAccountId);
    return a ? `app:${a.userId ?? a.id}` : null;
  })();
  useEffect(() => {
    if (!seenKey) return;
    const t = window.setTimeout(() => setSeenNotices(loadSeenNotices(seenKey)), 0);
    return () => window.clearTimeout(t);
  }, [seenKey]);

  // A new update or warning from the platform owner shows once at the top when it arrives
  useEffect(() => {
    if (!seenKey) return;
    const next = (db.notices ?? []).find(
      (n) => (n.kind === "UPDATE" || n.kind === "WARNING") && !seenNotices.has(n.id) && !bannerShownRef.current.has(n.id),
    );
    if (!next) return;
    bannerShownRef.current.add(next.id);
    const t = window.setTimeout(
      () =>
        setNoticeBanner({
          id: next.id,
          tone: next.kind === "UPDATE" ? "update" : "warning",
          title: next.title,
          body: next.body || undefined,
          link: next.link,
          unread: true,
        }),
      0,
    );
    return () => window.clearTimeout(t);
  }, [db.notices, seenNotices, seenKey]);

  const account = db.accounts.find((a) => a.id === db.activeAccountId) ?? null;

  const renderAlertBanners = () => {
    if (!updateBanner && !receiptAlert) return null;
    return (
      <div
        style={{
          position: "fixed",
          top: "calc(var(--ck-safe-top) + 8px)",
          left: 12,
          right: 12,
          zIndex: 9500,
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxWidth: 480,
          marginInline: "auto",
        }}
      >
        {receiptAlert && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 16,
              background: receiptAlert.status === "APPROVED" ? "#059669" : "#dc2626",
              color: "#fff",
              fontSize: 12,
              fontWeight: 800,
              boxShadow: "0 12px 28px rgba(0,0,0,0.28)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <span>{receiptAlert.text}</span>
            <button
              type="button"
              onClick={() => setReceiptAlert(null)}
              style={{ border: 0, borderRadius: 10, padding: "4px 10px", background: "rgba(255,255,255,0.22)", color: "#fff", fontWeight: 900, fontSize: 11, flexShrink: 0 }}
            >
              إغلاق
            </button>
          </div>
        )}
        {updateBanner && (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 16,
              background: "linear-gradient(90deg, #0b888f, #04c297)",
              color: "#fff",
              fontSize: 12,
              fontWeight: 800,
              boxShadow: "0 12px 28px rgba(0,0,0,0.28)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div>{updateBanner.title} (v{updateBanner.version})</div>
              <div style={{ fontSize: 11, opacity: 0.92, marginTop: 2 }}>{updateBanner.message}</div>
            </div>
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <a
                href={updateBanner.url}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: "none", borderRadius: 10, padding: "5px 10px", background: "#fff", color: "#0b888f", fontWeight: 900, fontSize: 11 }}
              >
                فتح
              </a>
              <button
                type="button"
                onClick={() => setUpdateBanner(null)}
                style={{ border: 0, borderRadius: 10, padding: "5px 8px", background: "rgba(255,255,255,0.22)", color: "#fff", fontWeight: 900, fontSize: 11 }}
              >
                ×
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  if (!account || !db.authToken) {
    return (
      <>
        {!splashDone && <AnimatedSplash onDone={() => setSplashDone(true)} />}
        {renderAlertBanners()}
        <AuthView
          db={db}
          notice={authNotice}
          onAuthSuccess={(nextDb) => {
            const loggedAcc = nextDb.accounts.find((a) => a.id === nextDb.activeAccountId);
            const finalDb = loggedAcc?.isMarketer
              ? seedMarketerDemoIntoDB(
                  nextDb,
                  loggedAcc.id,
                  loggedAcc.businessType || "SHOP",
                  loggedAcc.marketerCanAdmin !== false ? "ADMIN" : "WAITER",
                )
              : nextDb;
            saveDB(finalDb);
            setDb(finalDb);
            setAuthNotice(null);
            setBioUnlocked(true);
            setShowMarketerPicker(Boolean(loggedAcc?.isMarketer));
            setTab("home");
            if (finalDb.activeAccountId) {
              triggerPostLoginSetup(finalDb.activeAccountId);
            }
          }}
        />
      </>
    );
  }

  const isMarketer = Boolean(account.isMarketer);

  if (isMarketer && showMarketerPicker) {
    return (
      <>
        {!splashDone && <AnimatedSplash onDone={() => setSplashDone(true)} />}
        {splashDone &&
          bioInfo.checked &&
          bioInfo.available &&
          isBiometricEnabled() &&
          (!getBiometricAccountId() || getBiometricAccountId() === account.id) &&
          !bioUnlocked && (
            <BiometricLockScreen
              account={account}
              biometryType={bioInfo.biometryType}
              onUnlocked={() => setBioUnlocked(true)}
              onUsePassword={() => {
                setAuthNotice(null);
                setMoreNotice(null);
                setBioUnlocked(true);
                setShowMarketerPicker(false);
                updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
              }}
            />
          )}
        {splashDone && bioUnlocked && setupPrompt && (
          <PostLoginSetupSheet
            accountId={setupPrompt.accountId}
            initialStep={setupPrompt.initialStep}
            initialPermissions={setupPrompt.perms}
            biometryType={bioInfo.biometryType}
            showBiometricStep={setupPrompt.showBiometricStep}
            onPermissionsUpdated={(status) => {
              if (status.notifications) setReminderTick((t) => t + 1);
            }}
            onBiometricEnabled={() => setBioUnlocked(true)}
            onDone={() => setSetupPrompt(null)}
          />
        )}
        {renderAlertBanners()}
        <MarketerDemoView
          account={account}
          onSelect={(businessType, role) => {
            updateDb((prev) => seedMarketerDemoIntoDB(prev, account.id, businessType, role));
            setShowMarketerPicker(false);
            setTab("home");
          }}
          onLogout={() => {
            setAuthNotice(null);
            setMoreNotice(null);
            setShowMarketerPicker(false);
            updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
          }}
        />
      </>
    );
  }

  const subStatus = isMarketer
    ? {
        plan: "PRO" as const,
        endDateIso: null,
        state: "ACTIVE" as const,
        daysRemaining: 999,
        graceDaysLeft: 0,
        canCreateInvoices: true,
      }
    : getLocalSubscriptionStatus(account, nowMs);

  const accId = account.id;
  const biz = BUSINESS_OPTIONS.find((b) => b.value === account.businessType)!;
  const isRestaurant = account.businessType === "RESTAURANT";
  const isDebtBook = account.businessType === "DEBT_BOOK";
  const isCharging = account.businessType === "CHARGING_POINT";
  const isLedgerOnly = isDebtBook || isCharging;

  const pendingCount = (db.pendingSync ?? []).filter((q) => canSend(q, account)).length;

  // The bell: the platform owner's messages, and this phone's own sync alerts
  const bellItems: BellItem[] = (() => {
    const list: BellItem[] = [];
    if (db.lastSyncError && pendingCount > 0) {
      list.push({
        id: `server-error:${db.lastSyncError.at}`,
        tone: "error",
        title: "السيرفر ما استلم الحركات",
        body: `${db.lastSyncError.message}. ${pendingCount} حركة محفوظة على الجوال وبتنبعث لحالها لما يرجع السيرفر.`,
        at: db.lastSyncError.at,
        unread: true,
      });
    }
    for (const f of db.syncFailures ?? []) {
      list.push({
        id: `sync-failure:${f.id}`,
        tone: "error",
        title: f.kind === "SALE" || f.kind === "DEBT_PAY" ? "فاتورة ما انحفظت على السيرفر" : "حركة ما انحفظت على السيرفر",
        body: f.error,
        at: f.at,
        unread: true,
      });
    }
    if (pendingCount > 0 && !db.lastSyncError && typeof navigator !== "undefined" && !navigator.onLine) {
      list.push({
        id: `waiting:${pendingCount}`,
        tone: "warning",
        title: `بدون إنترنت: ${pendingCount} حركة محفوظة على الجوال`,
        body: "بتنبعث للسيرفر لحالها أول ما يرجع الإنترنت.",
        unread: false,
      });
    }
    for (const n of db.notices ?? []) {
      list.push({
        id: n.id,
        tone: n.kind === "UPDATE" ? "update" : n.kind === "WARNING" ? "warning" : "info",
        title: n.title,
        body: n.body || undefined,
        at: n.createdAt,
        link: n.link,
        unread: true,
      });
    }
    return list.map((i) => ({ ...i, unread: i.unread && !seenNotices.has(i.id) }));
  })();
  const markNoticesSeen = (ids: string[]) => {
    if (!seenKey) return;
    setSeenNotices((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      saveSeenNotices(seenKey, next);
      return next;
    });
  };
  const accCategories = db.categories.filter((c) => c.accountId === accId);
  const accProducts = db.products.filter((p) => p.accountId === accId);
  const accTables = db.tables.filter((t) => t.accountId === accId);
  const accInvoices = db.invoices.filter((i) => i.accountId === accId).sort((a, b) => b.number - a.number);
  const accDebtors = db.debtors.filter((d) => d.accountId === accId);
  const accEntries = db.debtEntries.filter((e) => e.accountId === accId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const accTickets = db.chargingTickets.filter((t) => t.accountId === accId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const accExpenses = db.expenses.filter((e) => e.accountId === accId).sort((a, b) => b.spentAt.localeCompare(a.spentAt));
  const accPurchases = db.purchases.filter((p) => p.accountId === accId).sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt));

  const recordSale = (input: {
    items: { productId: string | null; name: string; qty: number; unitPriceCents: number; unitCostCents: number }[];
    method: PaymentMethod;
    provider?: PaymentProviderId;
    debtorId?: string;
    label?: string;
  }) => {
    if (!subStatus.canCreateInvoices) {
      setShowSubModal(true);
      return;
    }
    updateDb((prev) => {
      const totalCents = input.items.reduce((s, it) => s + Math.round(it.qty * it.unitPriceCents), 0);
      const cogsCents = input.items.reduce((s, it) => s + Math.round(it.qty * it.unitCostCents), 0);
      const number = getNextInvoiceNumber(prev, accId);
      const invId = newId();
      const debtor = input.method === "DEBT" && input.debtorId
        ? prev.debtors.find((d) => d.id === input.debtorId)
        : undefined;
      const now = new Date().toISOString();

      const nextInvoices = [
        {
          id: invId,
          accountId: accId,
          number,
          tableName: input.method === "DEBT" ? (debtor?.name ? `دين - ${debtor.name}` : "دين") : (input.label || "بيع مباشر"),
          totalCents,
          cogsCents,
          method: input.method,
          provider: input.provider,
          customerPhone: debtor?.phone,
          status: "PAID" as const,
          items: input.items,
          createdAt: now,
        },
        ...prev.invoices,
      ];

      let nextDebtors = prev.debtors;
      let nextEntries = prev.debtEntries;
      if (input.method === "DEBT" && debtor) {
        nextDebtors = prev.debtors.map((d) =>
          d.id === debtor.id ? applyDebt(d, -totalCents, now) : d,
        );
        nextEntries = [
          {
            id: newId(),
            accountId: accId,
            debtorId: debtor.id,
            invoiceId: invId,
            amountCents: -totalCents,
            note: input.items.map((i) => i.name).join("، ").slice(0, 120),
            createdAt: now,
          },
          ...prev.debtEntries,
        ];
      }

      return {
        ...prev,
        invoices: nextInvoices,
        debtors: nextDebtors,
        debtEntries: nextEntries,
        pendingSync: [
          ...(prev.pendingSync ?? []),
          {
            id: newId(),
            accountId: accId,
            kind: "SALE",
            payload: {
              clientUuid: invId,
              items: input.items,
              method: input.method,
              provider: input.provider,
              debtorId: input.debtorId,
              debtorName: debtor?.name,
              label: input.label,
            },
          },
        ],
      };
    });
  };

  const updateDebtor = (debtorId: string, details: { phone: string | null; creditLimitCents: number | null }) =>
    updateDb((prev) => {
      const target = prev.debtors.find((d) => d.id === debtorId);
      if (!target) return prev;
      return {
        ...prev,
        debtors: prev.debtors.map((d) =>
          d.id === debtorId ? { ...d, phone: details.phone ?? undefined, creditLimitCents: details.creditLimitCents ?? undefined } : d,
        ),
        pendingSync: [
          ...(prev.pendingSync ?? []),
          { id: newId(), accountId: accId, kind: "DEBTOR_UPDATE", payload: { debtorName: target.name, ...details } },
        ],
      };
    });

  const today = todayYmd();
  const todayInvoices = accInvoices.filter((i) => i.createdAt.slice(0, 10) === today);
  const todayPaid = todayInvoices.filter((i) => i.method !== "DEBT");
  const todaySales = todayPaid.reduce((s, i) => s + i.totalCents, 0);
  const todayCogs = todayPaid.reduce((s, i) => s + i.cogsCents, 0);
  const todayExpenses = accExpenses.filter((e) => e.spentAt.slice(0, 10) === today).reduce((s, e) => s + e.amountCents, 0);
  const todayProfit = todaySales - todayCogs - todayExpenses;
  const todayCash = todayPaid.filter((i) => i.method === "CASH").reduce((s, i) => s + i.totalCents, 0);
  const todayDigital = todayPaid.filter((i) => i.method === "DIGITAL").reduce((s, i) => s + i.totalCents, 0);
  const totalDebtDue = accDebtors.reduce((s, d) => s + (d.balanceCents < 0 ? Math.abs(d.balanceCents) : 0), 0);
  const homeInvoices = isSeller ? todayInvoices : accInvoices;
  const isHomeHero = tab === "home" && !isRestaurant && !isLedgerOnly;

  const pageTitle =
    tab === "menu" ? (isRestaurant ? "المنيو" : "الأصناف")
      : tab === "sell" ? "بيع سريع"
        : tab === "debts" ? "دفتر الديون"
          : tab === "invoices" ? (isSeller ? "فواتيري اليوم" : "الفواتير")
            : tab === "purchases" ? "المشتريات والمصاريف"
              : tab === "reports" ? "التقارير"
              : tab === "more" ? "المزيد"
                : isRestaurant ? "الطاولات"
                  : isCharging ? "دفتر نقطة شحن"
                    : isDebtBook ? "دفتر الديون"
                      : account.shopName;

  const allNavItems: { id: Tab; label: string; icon: NavIconId }[] = isLedgerOnly
    ? [
        { id: "home", label: isCharging ? "نقطة الشحن" : "دفتر الديون", icon: "invoices" },
        { id: "invoices", label: "الفواتير", icon: "invoices" },
        { id: "more", label: "المزيد", icon: "more" },
      ]
    : isRestaurant
      ? [
          { id: "home", label: "الطاولات", icon: "tables" },
          { id: "menu", label: "المنيو", icon: "items" },
          { id: "invoices", label: "الفواتير", icon: "invoices" },
          { id: "more", label: "المزيد", icon: "more" },
        ]
      : [
          { id: "home", label: "الرئيسية", icon: "home" },
          { id: "menu", label: account.businessType === "PHARMACY" ? "الأدوية" : "الأصناف", icon: "items" },
          { id: "sell", label: "بيع", icon: "sell" },
          { id: "invoices", label: "الفواتير", icon: "invoices" },
          { id: "more", label: "المزيد", icon: "more" },
        ];
  // Same bar as the website: a seller has no items or full invoices tab
  const navItems = isSeller ? allNavItems.filter((it) => it.id !== "menu" && it.id !== "invoices") : allNavItems;

  return (
    <>
      {!splashDone && <AnimatedSplash onDone={() => setSplashDone(true)} />}
      {splashDone &&
        bioInfo.checked &&
        bioInfo.available &&
        isBiometricEnabled() &&
        (!getBiometricAccountId() || getBiometricAccountId() === account.id) &&
        !bioUnlocked && (
        <BiometricLockScreen
          account={account}
          biometryType={bioInfo.biometryType}
          onUnlocked={() => setBioUnlocked(true)}
          onUsePassword={() => {
            setAuthNotice(null);
            setMoreNotice(null);
            setBioUnlocked(true);
            updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
          }}
        />
      )}
      {splashDone && bioUnlocked && setupPrompt && (
        <PostLoginSetupSheet
          accountId={setupPrompt.accountId}
          initialStep={setupPrompt.initialStep}
          initialPermissions={setupPrompt.perms}
          biometryType={bioInfo.biometryType}
          showBiometricStep={setupPrompt.showBiometricStep}
          onPermissionsUpdated={(status) => {
            if (status.notifications) {
              setReminderTick((t) => t + 1);
            }
          }}
          onBiometricEnabled={() => {
            setBioUnlocked(true);
          }}
          onDone={() => setSetupPrompt(null)}
        />
      )}
      {renderAlertBanners()}
      <div className="ck-glass" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
        <div className="ck-glass__glow" aria-hidden="true"><i /><i /></div>
        {isMarketer && (
          <div
            style={{
              position: "relative",
              zIndex: 40,
              padding: "calc(var(--ck-safe-top) + 6px) 12px 6px",
              background: "var(--glass)",
              borderBottom: "1px solid var(--glass-line)",
              WebkitBackdropFilter: "blur(16px)",
              backdropFilter: "blur(16px)",
            }}
          >
            <div
              className="ck-container"
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                fontSize: 11,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                <span className="ck-badge ck-badge--awaiting">عرض وهمي أوفلاين</span>
                <b className="ck-truncate" style={{ color: "var(--ck-text)" }}>
                  {biz.shortLabel} ({account.role === "WAITER" ? "موظف" : "مدير"})
                </b>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {account.marketerCanAdmin !== false &&
                  account.marketerCanStaff !== false &&
                  account.businessType !== "DEBT_BOOK" && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDb((prev) => ({
                          ...prev,
                          accounts: prev.accounts.map((a) =>
                            a.id === accId
                              ? { ...a, role: a.role === "WAITER" ? "ADMIN" : "WAITER" }
                              : a,
                          ),
                        }))
                      }
                      style={{
                        border: "1px solid var(--glass-line)",
                        borderRadius: 9,
                        padding: "5px 9px",
                        background: "rgba(var(--teal), 0.12)",
                        color: "rgb(var(--teal))",
                        fontSize: 11,
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      {account.role === "WAITER" ? "واجهة المدير" : "واجهة الموظف"}
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() =>
                    updateDb((prev) =>
                      seedMarketerDemoIntoDB(
                        prev,
                        accId,
                        account.businessType,
                        account.role === "WAITER" ? "WAITER" : "ADMIN",
                      ),
                    )
                  }
                  style={{
                    border: "1px solid rgba(234, 88, 12, 0.35)",
                    borderRadius: 9,
                    padding: "5px 9px",
                    background: "rgba(245, 158, 11, 0.12)",
                    color: "#c95224",
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  تصفير
                </button>
                <button
                  type="button"
                  onClick={() => setShowMarketerPicker(true)}
                  style={{
                    border: 0,
                    borderRadius: 9,
                    padding: "5px 10px",
                    background: "linear-gradient(135deg, #12a3a6, #0a7480)",
                    color: "#fff",
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  تبديل الواجهة
                </button>
              </div>
            </div>
          </div>
        )}
        {noticeBanner && !isMarketer && (
          <NoticeBanner
            item={noticeBanner}
            onClose={() => {
              markNoticesSeen([noticeBanner.id]);
              setNoticeBanner(null);
            }}
          />
        )}
        <header className="ck-header" style={isMarketer ? { paddingBlockStart: 10 } : undefined}>
          <div className="ck-container">
            <div className="ck-header__top">
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                {tab !== "home" && (
                  <button
                    type="button"
                    onClick={() => setTab("home")}
                    aria-label="رجوع"
                    className="ck-header__icon-btn"
                    style={{ flexShrink: 0 }}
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
                )}
                <div style={{ width: 40, height: 40, borderRadius: 12, overflow: "hidden", flexShrink: 0 }}>
                  <img src="./logo.png" alt="كاشير" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                <div className="ck-header__shop">
                  <h1 className="ck-header__title ck-truncate" style={isHomeHero ? undefined : { fontSize: 19 }}>{pageTitle}</h1>
                  <p className="ck-header__subtitle ck-truncate">{account.shopName} · {biz.shortLabel}</p>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              {!isMarketer && <NoticesBell items={bellItems} onSeen={markNoticesSeen} />}
              <UserAccountMenu
                account={account}
                businessLabel={biz.shortLabel}
                authToken={db.authToken}
                onPermissionsGranted={() => setReminderTick((t) => t + 1)}
                onUpdateAccount={(patch) =>
                  updateDb((prev) => ({
                    ...prev,
                    accounts: prev.accounts.map((a) => (a.id === accId ? { ...a, ...patch } : a)),
                  }))
                }
                onLogout={() => {
                  setAuthNotice(null);
                  setMoreNotice(null);
                  updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
                }}
              />
              </div>
            </div>

            {isHomeHero && (
              <>
                <div className="ck-stats">
                  <div className="ck-stat ck-stat--sales">
                    <span className="ck-stat__label ck-hero__label">{isSeller ? "مبيعاتي اليوم" : "مبيعات اليوم"}</span>
                    <span className="ck-hero__amount">{formatMoney(todaySales, account.currency)}</span>
                  </div>
                  <div className="ck-stat ck-stat--cash">
                    <span className="ck-stat__label">نقدي</span>
                    <span className="ck-stat__value ck-num">{formatMoney(todayCash, account.currency)}</span>
                  </div>
                  <div className="ck-stat ck-stat--digital">
                    <span className="ck-stat__label">إلكتروني</span>
                    <span className="ck-stat__value ck-num">{formatMoney(todayDigital, account.currency)}</span>
                  </div>
                  <div className="ck-stat ck-stat--profit">
                    <span className="ck-stat__label">{isSeller ? "الفواتير" : "صافي الربح"}</span>
                    <span className="ck-stat__value ck-num">
                      {isSeller ? todayInvoices.length : formatMoney(todayProfit, account.currency)}
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        <main
          className="ck-container"
          style={{
            flex: 1,
            paddingTop: 16,
            paddingBottom: "calc(var(--ck-nav-height) + var(--ck-safe-bottom) + 28px)",
          }}
        >
          {account.isTrial && subStatus.state === "ACTIVE" && (
            <div
              style={{
                marginBottom: 12,
                padding: "10px 14px",
                borderRadius: 14,
                background: "linear-gradient(90deg, #f59e0b, #ea580c)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>حساب تجريبي · الشهر المجاني</span>
              <span>متبقي {subStatus.daysRemaining} يوم</span>
            </div>
          )}
          {subStatus.state === "EXPIRING_SOON" && (
            <div
              style={{
                marginBottom: 12,
                padding: "10px 14px",
                borderRadius: 14,
                background: "linear-gradient(90deg, #f59e0b, #ea580c)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>تنبيه: ينتهي اشتراكك خلال {subStatus.daysRemaining} أيام</span>
              <button
                type="button"
                onClick={() => setShowSubModal(true)}
                style={{ border: 0, borderRadius: 10, padding: "5px 10px", background: "#fff", color: "#ea580c", fontWeight: 900, fontSize: 11, cursor: "pointer" }}
              >
                تجديد
              </button>
            </div>
          )}

          {subStatus.state === "GRACE_PERIOD" && (
            <div
              style={{
                marginBottom: 12,
                padding: "10px 14px",
                borderRadius: 14,
                background: "#dc2626",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>فترة السماح (متبقي {subStatus.graceDaysLeft} أيام) · جدد لتجنب القراءة فقط</span>
              <button
                type="button"
                onClick={() => setShowSubModal(true)}
                style={{ border: 0, borderRadius: 10, padding: "5px 10px", background: "#fff", color: "#dc2626", fontWeight: 900, fontSize: 11, cursor: "pointer" }}
              >
                تجديد الآن
              </button>
            </div>
          )}

          {(subStatus.state === "READ_ONLY" || subStatus.state === "SUSPENDED") && (
            <div
              style={{
                marginBottom: 12,
                padding: "12px 14px",
                borderRadius: 14,
                background: "#7f1d1d",
                color: "#fff",
                fontSize: 12,
                fontWeight: 800,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>وضع القراءة فقط: الفواتير الجديدة متوقفة، ويمكنك عرض التقارير والديون والتجديد.</span>
              <button
                type="button"
                onClick={() => setShowSubModal(true)}
                style={{ border: 0, borderRadius: 10, padding: "6px 12px", background: "#fff", color: "#7f1d1d", fontWeight: 900, fontSize: 11, cursor: "pointer", flexShrink: 0 }}
              >
                تفعيل الاشتراك
              </button>
            </div>
          )}
          {tab === "home" && isRestaurant && (
            <TablesView
              canDelete={!isSeller}
              tables={accTables}
              categories={accCategories}
              products={accProducts}
              debtors={accDebtors}
              currency={account.currency}
              onAddTable={(name) =>
                updateDb((prev) => ({
                  ...prev,
                  tables: [...prev.tables, { id: newId(), accountId: accId, name, status: "AVAILABLE", items: [] }],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "TABLE_CREATE", payload: { name } },
                  ],
                }))
              }
              onDeleteTable={(tid) =>
                updateDb((prev) => {
                  const target = prev.tables.find((t) => t.id === tid);
                  return {
                    ...prev,
                    tables: prev.tables.filter((t) => t.id !== tid),
                    pendingSync: target
                      ? [...(prev.pendingSync ?? []), { id: newId(), accountId: accId, kind: "TABLE_DELETE", payload: { name: target.name } }]
                      : prev.pendingSync,
                  };
                })
              }
              onUpdateTableItems={(tid, items) =>
                updateDb((prev) => ({
                  ...prev,
                  tables: prev.tables.map((t) =>
                    t.id === tid ? { ...t, items, status: items.length === 0 ? "AVAILABLE" : "OCCUPIED", localOrder: items.length > 0 } : t,
                  ),
                }))
              }
              onSetTableStatus={(tid, status) =>
                updateDb((prev) => ({
                  ...prev,
                  tables: prev.tables.map((t) => (t.id === tid ? { ...t, status, localOrder: t.items.length > 0 } : t)),
                }))
              }
              onPayTable={(tid, method, provider, debtorId) => {
                const table = accTables.find((t) => t.id === tid);
                if (!table || table.items.length === 0) return;
                recordSale({
                  items: table.items.map((it) => {
                    const p = accProducts.find((pr) => pr.id === it.productId);
                    return {
                      productId: it.productId,
                      name: it.name,
                      qty: it.qty,
                      unitPriceCents: it.unitPriceCents,
                      unitCostCents: p?.costCents ?? 0,
                    };
                  }),
                  method,
                  provider,
                  debtorId,
                  label: table.name,
                });
                updateDb((prev) => ({
                  ...prev,
                  tables: prev.tables.map((t) => (t.id === tid ? { ...t, items: [], status: "AVAILABLE", localOrder: false } : t)),
                }));
              }}
            />
          )}

          {tab === "home" && isLedgerOnly && (
            <DebtChargingView
              seller={isSeller}
              mode={account.businessType as "DEBT_BOOK" | "CHARGING_POINT"}
              debtors={accDebtors}
              entries={accEntries}
              tickets={accTickets}
              shopName={account.shopName}
              invoices={accInvoices}
              currency={account.currency}
              onAddDebtor={(name, phone) => {
                const clean = name.trim().replace(/\s+/g, " ");
                if (clean.length < 2) return "اكتب الاسم (حرفين فأكثر)";
                if (accDebtors.some((d) => d.name === clean)) return "هذا الاسم موجود مسبقاً";
                const now = new Date().toISOString();
                updateDb((prev) => ({
                  ...prev,
                  debtors: [
                    { id: newId(), accountId: accId, name: clean, phone: phone?.trim() || undefined, balanceCents: 0, createdAt: now, updatedAt: now },
                    ...prev.debtors,
                  ],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "DEBTOR_CREATE", payload: { name: clean, phone: phone?.trim() || undefined } },
                  ],
                }));
                return null;
              }}
              onAddDebt={(debtorId, amountCents, note) =>
                recordSale({
                  items: [{ productId: null, name: note || "تسجيل دين", qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                  method: "DEBT",
                  debtorId,
                })
              }
              onUpdateDebtor={updateDebtor}
              onPayDebtor={(debtorId, amountCents, method, provider, note) => {
                updateDb((prev) => {
                  const d = prev.debtors.find((x) => x.id === debtorId);
                  if (!d) return prev;
                  const now = new Date().toISOString();
                  const invId = newId();
                  const num = getNextInvoiceNumber(prev, accId);
                  const lbl = note || (method === "DIGITAL" ? "سداد إلكتروني" : "سداد نقدي");
                  return {
                    ...prev,
                    debtors: prev.debtors.map((x) =>
                      x.id === debtorId ? applyDebt(x, amountCents, now) : x,
                    ),
                    invoices: [
                      {
                        id: invId,
                        accountId: accId,
                        number: num,
                        tableName: `سداد - ${d.name}`,
                        totalCents: amountCents,
                        cogsCents: 0,
                        method,
                        provider,
                        customerPhone: d.phone,
                        status: "PAID",
                        items: [{ name: lbl, qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                        createdAt: now,
                      },
                      ...prev.invoices,
                    ],
                    debtEntries: [
                      {
                        id: newId(),
                        accountId: accId,
                        debtorId,
                        invoiceId: invId,
                        amountCents,
                        method,
                        provider,
                        note: lbl,
                        createdAt: now,
                      },
                      ...prev.debtEntries,
                    ],
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "DEBT_PAY",
                        payload: {
                          clientUuid: invId,
                          debtorName: d.name,
                          amountCents,
                          method,
                          provider,
                          note: lbl,
                        },
                      },
                    ],
                  };
                });
              }}
              onQuickSale={(input) => recordSale(input)}
              onStartCharging={(items, note) => {
                const totalCents = items.reduce((s, it) => s + it.qty * it.unitPriceCents, 0);
                updateDb((prev) => ({
                  ...prev,
                  chargingTickets: [
                    { id: newId(), accountId: accId, customerNote: note, items, totalCents, createdAt: new Date().toISOString() },
                    ...prev.chargingTickets,
                  ],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "CHARGING_START", payload: { customerNote: note, totalCents, items } },
                  ],
                }));
              }}
              onCompleteCharging={(ticketId, method, provider, debtorId) => {
                const tk = accTickets.find((t) => t.id === ticketId);
                if (!tk) return;
                recordSale({
                  items: tk.items.map((it) => ({ productId: null, name: it.name, qty: it.qty, unitPriceCents: it.unitPriceCents, unitCostCents: 0 })),
                  method,
                  provider,
                  debtorId,
                  label: "شحن جديد",
                });
                updateDb((prev) => ({
                  ...prev,
                  chargingTickets: prev.chargingTickets.filter((t) => t.id !== ticketId),
                }));
              }}
              onCancelCharging={(ticketId) =>
                updateDb((prev) => ({
                  ...prev,
                  chargingTickets: prev.chargingTickets.filter((t) => t.id !== ticketId),
                }))
              }
            />
          )}

          {tab === "home" && !isRestaurant && !isLedgerOnly && (
            <div className="ck-stack">
              <section>
                <div className="ck-section-head">
                  <h2 className="ck-section-title">إجراءات سريعة</h2>
                </div>
                <div className="ck-quick-actions">
                  <button type="button" onClick={(e) => openTile(e.currentTarget, "sell")} className="ck-tile ck-tile--sale">
                    <span className="ck-tile__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 5v14M5 12h14" />
                        <path d="M19 5l1.5-1.5M5 5L3.5 3.5" strokeWidth="1.5" />
                      </svg>
                    </span>
                    <span className="ck-tile__title">{account.businessType === "PHARMACY" ? "صرف وبيع" : "بيع سريع"}</span>
                    <span className="ck-tile__hint">فاتورة فورية</span>
                  </button>

                  {!isSeller && (
                    <>
                    <button type="button" onClick={(e) => openTile(e.currentTarget, "purchases")} className="ck-tile ck-tile--purchase">
                      <span className="ck-tile__icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="9" cy="20" r="1.5" />
                          <circle cx="18" cy="20" r="1.5" />
                          <path d="M3 4h2l2.4 11h11l2-8H6.5" />
                        </svg>
                      </span>
                      <span className="ck-tile__title">المشتريات</span>
                      <span className="ck-tile__hint">موردين ومصاريف</span>
                    </button>

                    <button type="button" onClick={(e) => openTile(e.currentTarget, "debts")} className="ck-tile ck-tile--menu">
                      <span className="ck-tile__icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                          <path d="M9 8h6M9 12h4" />
                        </svg>
                      </span>
                      <span className="ck-tile__title">دفتر الديون</span>
                      <span className="ck-tile__hint">{formatMoney(totalDebtDue, account.currency)}</span>
                    </button>
                    </>
                  )}

                  <button type="button" onClick={(e) => openTile(e.currentTarget, "invoices")} className="ck-tile ck-tile--debts">
                    <span className="ck-tile__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
                        <path d="M9 8h6M9 12h6" />
                      </svg>
                    </span>
                    <span className="ck-tile__title">{isSeller ? "فواتيري اليوم" : "الفواتير"}</span>
                    <span className="ck-tile__hint">{isSeller ? todayInvoices.length : accInvoices.length} فاتورة</span>
                  </button>
                </div>
              </section>

              <section>
                <div className="ck-section-head">
                  <h2 className="ck-section-title">{isSeller ? "فواتيري اليوم" : "الفواتير"}</h2>
                  <button type="button" onClick={() => setTab("invoices")} className="ck-section-link" style={{ border: 0, background: "none" }}>
                    عرض الكل ‹
                  </button>
                </div>
                {homeInvoices.length === 0 ? (
                  <div className="ck-card" style={{ textAlign: "center", fontSize: 13, color: "var(--ck-text-muted)" }}>
                    لا توجد فواتير بعد
                  </div>
                ) : (
                  <div className="ck-stack ck-stack-sm">
                    {homeInvoices.slice(0, 5).map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => setTab("invoices")}
                        className="ck-card ck-card--interactive ck-glass__invoice"
                      >
                        <MethodIcon method={inv.method} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <b style={{ fontSize: 13 }}>#{inv.number} · {inv.tableName}</b>
                          <div style={{ fontSize: 11, color: "var(--ck-text-muted)" }}>
                            {inv.method === "CASH" ? "نقدي" : inv.method === "DIGITAL" ? "إلكتروني" : "دين"}
                          </div>
                        </div>
                        <b className="ck-num" style={{ fontSize: 14 }}>
                          {formatMoney(inv.totalCents, account.currency)}
                        </b>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === "debts" && !isLedgerOnly && (
            <DebtChargingView
              mode="DEBT_BOOK"
              debtors={accDebtors}
              entries={accEntries}
              tickets={accTickets}
              shopName={account.shopName}
              invoices={accInvoices}
              currency={account.currency}
              onAddDebtor={(name, phone) => {
                const clean = name.trim().replace(/\s+/g, " ");
                if (clean.length < 2) return "اكتب الاسم (حرفين فأكثر)";
                if (accDebtors.some((d) => d.name === clean)) return "هذا الاسم موجود مسبقاً";
                const now = new Date().toISOString();
                updateDb((prev) => ({
                  ...prev,
                  debtors: [
                    { id: newId(), accountId: accId, name: clean, phone: phone?.trim() || undefined, balanceCents: 0, createdAt: now, updatedAt: now },
                    ...prev.debtors,
                  ],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "DEBTOR_CREATE", payload: { name: clean, phone: phone?.trim() || undefined } },
                  ],
                }));
                return null;
              }}
              onAddDebt={(debtorId, amountCents, note) =>
                recordSale({
                  items: [{ productId: null, name: note || "تسجيل دين", qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                  method: "DEBT",
                  debtorId,
                })
              }
              onUpdateDebtor={updateDebtor}
              onPayDebtor={(debtorId, amountCents, method, provider, note) => {
                updateDb((prev) => {
                  const d = prev.debtors.find((x) => x.id === debtorId);
                  if (!d) return prev;
                  const now = new Date().toISOString();
                  const invId = newId();
                  const num = getNextInvoiceNumber(prev, accId);
                  const lbl = note || (method === "DIGITAL" ? "سداد إلكتروني" : "سداد نقدي");
                  return {
                    ...prev,
                    debtors: prev.debtors.map((x) =>
                      x.id === debtorId ? applyDebt(x, amountCents, now) : x,
                    ),
                    invoices: [
                      {
                        id: invId,
                        accountId: accId,
                        number: num,
                        tableName: `سداد - ${d.name}`,
                        totalCents: amountCents,
                        cogsCents: 0,
                        method,
                        provider,
                        customerPhone: d.phone,
                        status: "PAID",
                        items: [{ name: lbl, qty: 1, unitPriceCents: amountCents, unitCostCents: 0 }],
                        createdAt: now,
                      },
                      ...prev.invoices,
                    ],
                    debtEntries: [
                      {
                        id: newId(),
                        accountId: accId,
                        debtorId,
                        invoiceId: invId,
                        amountCents,
                        method,
                        provider,
                        note: lbl,
                        createdAt: now,
                      },
                      ...prev.debtEntries,
                    ],
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "DEBT_PAY",
                        payload: {
                          clientUuid: invId,
                          debtorName: d.name,
                          amountCents,
                          method,
                          provider,
                          note: lbl,
                        },
                      },
                    ],
                  };
                });
              }}
              onQuickSale={(input) => recordSale(input)}
              onStartCharging={() => {}}
              onCompleteCharging={() => {}}
              onCancelCharging={() => {}}
            />
          )}

          {tab === "sell" && (
            <SellView
              businessType={account.businessType}
              categories={accCategories}
              products={accProducts}
              debtors={accDebtors}
              currency={account.currency}
              onCompleteSale={recordSale}
            />
          )}

          {tab === "menu" && (
            <MenuView
              businessType={account.businessType}
              categories={accCategories}
              products={accProducts}
              currency={account.currency}
              onAddCategory={(name) => {
                const id = newId();
                updateDb((prev) => ({
                  ...prev,
                  categories: [...prev.categories, { id, accountId: accId, name }],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "CATEGORY_CREATE", payload: { id, name } },
                  ],
                }));
                return id;
              }}
              onUpdateCategory={(id, name) =>
                updateDb((prev) => {
                  const target = prev.categories.find((c) => c.id === id);
                  return {
                    ...prev,
                    categories: prev.categories.map((c) => (c.id === id ? { ...c, name } : c)),
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "CATEGORY_UPDATE",
                        payload: { previousName: target?.name ?? name, name },
                      },
                    ],
                  };
                })
              }
              onDeleteCategory={(id) =>
                updateDb((prev) => {
                  const target = prev.categories.find((c) => c.id === id);
                  return {
                    ...prev,
                    categories: prev.categories.filter((c) => c.id !== id),
                    pendingSync: target
                      ? [
                          ...(prev.pendingSync ?? []),
                          { id: newId(), accountId: accId, kind: "CATEGORY_DELETE", payload: { name: target.name } },
                        ]
                      : prev.pendingSync,
                  };
                })
              }
              onAddProduct={(input) =>
                updateDb((prev) => {
                  const cat = prev.categories.find((c) => c.id === input.categoryId);
                  return {
                    ...prev,
                    products: [...prev.products, { ...input, id: newId(), accountId: accId }],
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "PRODUCT_CREATE",
                        payload: { ...input, categoryName: cat?.name },
                      },
                    ],
                  };
                })
              }
              onUpdateProduct={(id, input) =>
                updateDb((prev) => {
                  const target = prev.products.find((p) => p.id === id);
                  const cat = prev.categories.find((c) => c.id === input.categoryId);
                  return {
                    ...prev,
                    products: prev.products.map((p) => (p.id === id ? { ...input, id, accountId: accId } : p)),
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      {
                        id: newId(),
                        accountId: accId,
                        kind: "PRODUCT_UPDATE",
                        payload: {
                          previousName: target?.name ?? input.name,
                          name: input.name,
                          categoryName: cat?.name,
                          unit: input.unit,
                          priceCents: input.priceCents,
                          costCents: input.costCents,
                          barcode: input.barcode ?? null,
                          stripsPerBox: input.stripsPerBox ?? 1,
                          available: input.available,
                        },
                      },
                    ],
                  };
                })
              }
              onDeleteProduct={(id) =>
                updateDb((prev) => {
                  const target = prev.products.find((p) => p.id === id);
                  return {
                    ...prev,
                    products: prev.products.filter((p) => p.id !== id),
                    pendingSync: target
                      ? [...(prev.pendingSync ?? []), { id: newId(), accountId: accId, kind: "PRODUCT_DELETE", payload: { name: target.name } }]
                      : prev.pendingSync,
                  };
                })
              }
            />
          )}

          {tab === "invoices" && isSeller && (
            <MyInvoicesView invoices={todayInvoices} shopName={account.shopName} currency={account.currency} />
          )}

          {tab === "invoices" && !isSeller && (
            <InvoicesView
              businessType={account.businessType}
              shopName={account.shopName}
              invoices={accInvoices}
              expenses={accExpenses}
              purchases={accPurchases}
              currency={account.currency}
              authToken={db.authToken}
              pendingCount={pendingCount}
              onAddExpense={(title, amountCents) =>
                updateDb((prev) => ({
                  ...prev,
                  expenses: [{ id: newId(), accountId: accId, title, amountCents, spentAt: new Date().toISOString() }, ...prev.expenses],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "EXPENSE", payload: { title, amountCents } },
                  ],
                }))
              }
            />
          )}

          {tab === "purchases" && (
            <PurchasesView
              purchases={accPurchases}
              expenses={accExpenses}
              currency={account.currency}
              isManager={!isSeller}
              onAddPurchase={(input) =>
                updateDb((prev) => ({
                  ...prev,
                  purchases: [{ id: newId(), accountId: accId, ...input, purchasedAt: new Date().toISOString() }, ...prev.purchases],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "PURCHASE", payload: input },
                  ],
                }))
              }
              onUpdatePurchase={(id, input) => {
                if (isSeller) return;
                updateDb((prev) => {
                  const target = prev.purchases.find((p) => p.id === id && p.accountId === accId);
                  if (!target || target.paidCents >= target.totalCents) return prev;
                  return {
                    ...prev,
                    purchases: prev.purchases.map((p) =>
                      p.id === id && p.accountId === accId ? { ...p, ...input } : p
                    ),
                    pendingSync: [
                      ...(prev.pendingSync ?? []),
                      { id: newId(), accountId: accId, kind: "PURCHASE_UPDATE", payload: { id, ...input } },
                    ],
                  };
                });
              }}
              onAddExpense={(title, amountCents) =>
                updateDb((prev) => ({
                  ...prev,
                  expenses: [{ id: newId(), accountId: accId, title, amountCents, spentAt: new Date().toISOString() }, ...prev.expenses],
                  pendingSync: [
                    ...(prev.pendingSync ?? []),
                    { id: newId(), accountId: accId, kind: "EXPENSE", payload: { title, amountCents } },
                  ],
                }))
              }
            />
          )}

          {tab === "reports" && <ReportsView token={db.authToken} pendingCount={pendingCount} />}

          {tab === "more" && (
            <MoreView
              account={account}
              pendingSyncCount={pendingCount}
              lastSyncAt={db.lastSyncAt}
              syncFailures={db.syncFailures}
              onClearSyncFailures={() => updateDb((prev) => ({ ...prev, syncFailures: [] }))}
              statusNotice={moreNotice}
              onClearNotice={() => setMoreNotice(null)}
              onSwitchAccount={() => {
                setAuthNotice(null);
                setMoreNotice(null);
                updateDb((prev) => ({ ...prev, activeAccountId: null, authToken: null }));
              }}
              onOpenPurchases={isLedgerOnly || isSeller ? undefined : () => setTab("purchases")}
              onOpenReports={isSeller ? undefined : () => setTab("reports")}
              onOpenDebts={isLedgerOnly || isSeller ? undefined : () => setTab("debts")}
              onOpenSubscription={isSeller || isMarketer ? undefined : () => setShowSubModal(true)}
              onOpenMyInvoices={isSeller ? () => setTab("invoices") : undefined}
              canBackup={!isSeller}
              onExportBackup={async () => {
                const filename = `cashier-${account.username || accId.slice(0, 6)}-${todayYmd()}.json`;
                const backupPayload: AccountBackupPayload = {
                  version: 2,
                  exportedAt: new Date().toISOString(),
                  exportedByAccountId: accId,
                  exportedByUsername: account.username,
                  account,
                  categories: accCategories,
                  products: accProducts,
                  tables: accTables,
                  invoices: accInvoices,
                  debtors: accDebtors,
                  debtEntries: accEntries,
                  chargingTickets: accTickets,
                  expenses: accExpenses,
                  purchases: accPurchases,
                };
                const content = JSON.stringify(backupPayload, null, 2);
                const wk = (window as unknown as {
                  webkit?: { messageHandlers?: { cashierShare?: { postMessage: (msg: unknown) => void } } };
                }).webkit;
                if (wk?.messageHandlers?.cashierShare) {
                  wk.messageHandlers.cashierShare.postMessage({ filename, content });
                  setMoreNotice({ type: "success", text: "تم تجهيز النسخة الاحتياطية الخاصة بحسابك للمشاركة والحفظ." });
                  return;
                }
                try {
                  const file = new File([content], filename, { type: "application/json" });
                  if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
                    await navigator.share({ files: [file], title: "نسخة احتياطية - كاشير" });
                    setMoreNotice({ type: "success", text: "تم تصدير النسخة الاحتياطية الخاصة بحسابك بنجاح." });
                    return;
                  }
                } catch {
                  // user cancelled or unsupported
                }
                try {
                  await navigator.clipboard?.writeText(content);
                  setMoreNotice({ type: "success", text: "تم نسخ النسخة الاحتياطية بنجاح! يمكنك حفظها في الملاحظات أو إرسالها عبر واتساب." });
                } catch {
                  setMoreNotice({ type: "success", text: "بيانات حسابك محفوظة تلقائياً على الجهاز وفي السيرفر." });
                }
              }}
              onImportBackup={(rawJson) => {
                try {
                  const parsed = JSON.parse(rawJson) as Partial<AccountBackupPayload & LocalDB>;
                  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.invoices)) {
                    setMoreNotice({ type: "error", text: "ملف النسخة الاحتياطية غير صالح." });
                    return;
                  }
                  if (parsed.exportedByAccountId && parsed.exportedByAccountId !== accId) {
                    setMoreNotice({
                      type: "error",
                      text: "هذه النسخة الاحتياطية تخص حساباً آخر! لا يمكن استيرادها هنا للحفاظ على عدم خلط الحسابات.",
                    });
                    return;
                  }
                  const remap = <T extends { accountId?: string }>(arr: T[] | undefined) =>
                    Array.isArray(arr) ? arr.map((item) => ({ ...item, accountId: accId })) : [];
                  updateDb((prev) => ({
                    ...prev,
                    categories: [...prev.categories.filter((x) => x.accountId !== accId), ...remap(parsed.categories)],
                    products: [...prev.products.filter((x) => x.accountId !== accId), ...remap(parsed.products)],
                    tables: [...prev.tables.filter((x) => x.accountId !== accId), ...remap(parsed.tables)],
                    invoices: [...prev.invoices.filter((x) => x.accountId !== accId), ...remap(parsed.invoices)],
                    debtors: [...prev.debtors.filter((x) => x.accountId !== accId), ...remap(parsed.debtors)],
                    debtEntries: [...prev.debtEntries.filter((x) => x.accountId !== accId), ...remap(parsed.debtEntries)],
                    chargingTickets: [...prev.chargingTickets.filter((x) => x.accountId !== accId), ...remap(parsed.chargingTickets)],
                    expenses: [...prev.expenses.filter((x) => x.accountId !== accId), ...remap(parsed.expenses)],
                    purchases: [...prev.purchases.filter((x) => x.accountId !== accId), ...remap(parsed.purchases)],
                  }));
                  setMoreNotice({ type: "success", text: "تم استرجاع معلوماتك بنجاح!" });
                } catch {
                  setMoreNotice({ type: "error", text: "تعذر قراءة ملف النسخة الاحتياطية. تأكد أنه ملف JSON صحيح." });
                }
              }}
            />
          )}
        </main>

        {showSubModal && db.authToken && (
          <SubscriptionModal
            authToken={db.authToken}
            account={account}
            title="تجديد الاشتراك"
            onClose={() => setShowSubModal(false)}
            onActivated={(updatedAcc) => {
              updateDb((prev) => ({
                ...prev,
                accounts: prev.accounts.map((a) => (a.id === accId ? { ...a, ...updatedAcc } : a)),
              }));
              setShowSubModal(false);
            }}
          />
        )}

        <nav className="ck-bottom-nav">
          <div
            ref={navInnerRef}
            className="ck-bottom-nav__inner"
            style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
          >
            <div ref={navPillRef} className="ck-nav-pill" aria-hidden="true" />
            {navItems.map((it) => (
              <button
                key={it.id}
                type="button"
                data-tab={it.id}
                data-rgb={NAV_RGB[it.icon]}
                style={{ "--tab-rgb": NAV_RGB[it.icon] } as React.CSSProperties}
                onClick={() => setTab(it.id)}
                aria-current={tab === it.id ? "page" : undefined}
                className={`ck-nav-item ${tab === it.id ? "is-active" : ""}`}
              >
                <NavIcon id={it.icon} />
                <span>{it.label}</span>
              </button>
            ))}
          </div>
        </nav>
      </div>
    </>
  );
}
