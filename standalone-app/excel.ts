import type { ExportType } from "../src/lib/export-types";
import { API_BASE, loadDB } from "./store";
import { buildDemoReport } from "./demoExport";

type FileHosts = {
  Capacitor?: { nativePromise?: (plugin: string, method: string, options: object) => Promise<{ saved?: boolean }> };
  webkit?: { messageHandlers?: { cashierShare?: { postMessage: (body: object) => void } } };
};

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Android and iPhone web views cannot download, so the native side saves and shares the file. */
async function handOver(blob: Blob, filename: string): Promise<string> {
  const host = window as unknown as FileHosts;
  if (host.Capacitor?.nativePromise) {
    const res = await host.Capacitor.nativePromise("CashierFile", "save", { filename, base64: await toBase64(blob) });
    return res?.saved ? "انحفظ الملف في مجلد التنزيلات (Downloads)." : "الملف جاهز للحفظ أو المشاركة.";
  }
  const ios = host.webkit?.messageHandlers?.cashierShare;
  if (ios) {
    ios.postMessage({ filename, base64: await toBase64(blob) });
    return "الملف جاهز. احفظه في «الملفات» أو شاركه.";
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "نزل الملف في مجلد التنزيلات (Downloads).";
}

/** Gets the website's Excel file for this shop. The server builds it, so it needs internet. */
export async function downloadReport(token: string | null | undefined, type: ExportType, from: string, to: string): Promise<{ ok: boolean; text: string }> {
  // The field marketer's demo is built on the phone from the demo data, with no internet
  const local = loadDB();
  const active = local.accounts.find((a) => a.id === local.activeAccountId);
  if (active?.isMarketer) {
    try {
      const blob = buildDemoReport(local, active.id, type, from, to);
      return { ok: true, text: await handOver(blob, `cashier-demo-${type}-${from}_${to}.csv`) };
    } catch {
      return { ok: false, text: "تعذّر حفظ الملف على هذا الجهاز." };
    }
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/mobile/export?${new URLSearchParams({ type, from, to })}`, {
      headers: { Authorization: `Bearer ${token ?? ""}` },
    });
  } catch {
    // A server that is down, or older than this app, also ends up here
    return {
      ok: false,
      text: navigator.onLine ? "ما قدرنا نوصل لخدمة Excel على السيرفر. جرّب بعد شوي." : "تصدير Excel بده إنترنت. شبك الجهاز وجرّب مرة ثانية.",
    };
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, text: data.error || "ما قدرنا نجهّز الملف. جرّب مرة ثانية." };
  }
  try {
    return { ok: true, text: await handOver(await res.blob(), `cashier-${type}-${from}_${to}.xlsx`) };
  } catch {
    return { ok: false, text: "تعذّر حفظ الملف على هذا الجهاز." };
  }
}
