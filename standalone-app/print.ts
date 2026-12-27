type PrintHosts = {
  Capacitor?: { nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown> };
  webkit?: { messageHandlers?: { cashierPrint?: { postMessage: (body: object) => void } } };
};

/** Android and iPhone web views ignore window.print(), so the native side opens the print screen. */
export function printInvoice(jobName: string) {
  const host = window as unknown as PrintHosts;
  if (host.Capacitor?.nativePromise) {
    host.Capacitor.nativePromise("CashierPrint", "print", { jobName }).catch(() => {
      window.alert("تعذّر فتح الطباعة على هذا الجهاز");
    });
    return;
  }
  const ios = host.webkit?.messageHandlers?.cashierPrint;
  if (ios) {
    ios.postMessage({ jobName });
    return;
  }
  window.print();
}
