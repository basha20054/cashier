"use client";

export type OfflineInvoiceRecord = {
  uuid: string;
  branchName: string;
  cashierName: string;
  tableName: string;
  method: "CASH" | "DIGITAL" | "DEBT";
  provider?: string;
  totalCents: number;
  createdAt: string;
  items: { name: string; qty: number; unitPriceCents: number }[];
  syncedInvoiceId?: string;
};

export type SyncKind =
  | "QUICK_SALE"
  | "TABLE_ORDER_SAVE"
  | "TABLE_ORDER_PAY"
  | "PURCHASE"
  | "EXPENSE"
  | "DEBTOR_CREATE"
  | "DEBT_ADD"
  | "DEBT_PAY"
  | "CHARGING_CREATE"
  | "CHARGING_COMPLETE";

export type SyncItem = {
  id: string;
  kind: SyncKind;
  label: string;
  payload: unknown;
  createdAt: number;
  error?: string;
};

const DB_NAME = "cashier_offline_v1";
const DB_VERSION = 1;
const STORE_QUEUE = "queue";
const STORE_INVOICES = "invoices";
const STORE_CACHE = "cache";

export const OFFLINE_EVENT = "cashier-offline-change";

function notifyChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OFFLINE_EVENT));
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_INVOICES)) {
        db.createObjectStore(STORE_INVOICES, { keyPath: "uuid" });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = fn(store);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => db.close();
      }),
  );
}

export async function enqueueSyncItem(item: Omit<SyncItem, "createdAt"> & { createdAt?: number }): Promise<void> {
  await txPromise(STORE_QUEUE, "readwrite", (s) => s.put({ ...item, createdAt: item.createdAt ?? Date.now() }));
  notifyChange();
}

export async function getSyncQueue(): Promise<SyncItem[]> {
  try {
    const items = await txPromise<SyncItem[]>(STORE_QUEUE, "readonly", (s) => s.getAll());
    return items.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function removeSyncItem(id: string): Promise<void> {
  await txPromise(STORE_QUEUE, "readwrite", (s) => s.delete(id));
  notifyChange();
}

export async function markSyncItemError(id: string, error: string): Promise<void> {
  const existing = await txPromise<SyncItem | undefined>(STORE_QUEUE, "readonly", (s) => s.get(id));
  if (!existing) return;
  await txPromise(STORE_QUEUE, "readwrite", (s) => s.put({ ...existing, error }));
  notifyChange();
}

export async function saveOfflineInvoice(inv: OfflineInvoiceRecord): Promise<void> {
  await txPromise(STORE_INVOICES, "readwrite", (s) => s.put(inv));
}

export async function getOfflineInvoice(uuid: string): Promise<OfflineInvoiceRecord | null> {
  try {
    const res = await txPromise<OfflineInvoiceRecord | undefined>(STORE_INVOICES, "readonly", (s) => s.get(uuid));
    return res ?? null;
  } catch {
    return null;
  }
}

export async function markOfflineInvoiceSynced(uuid: string, invoiceId: string): Promise<void> {
  const existing = await getOfflineInvoice(uuid);
  if (!existing) return;
  await saveOfflineInvoice({ ...existing, syncedInvoiceId: invoiceId });
  notifyChange();
}

export async function setOfflineCache<T>(key: string, value: T): Promise<void> {
  try {
    await txPromise(STORE_CACHE, "readwrite", (s) => s.put({ key, value, updatedAt: Date.now() }));
  } catch {
    // Ignore storage quota or SSR errors
  }
}

export async function getOfflineCache<T>(key: string): Promise<T | null> {
  try {
    const res = await txPromise<{ key: string; value: T } | undefined>(STORE_CACHE, "readonly", (s) => s.get(key));
    return res?.value ?? null;
  } catch {
    return null;
  }
}
