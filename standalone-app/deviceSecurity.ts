export type BiometryType = "FACE" | "FINGERPRINT" | "BIOMETRIC" | "NONE";

export type BiometricCheckResult = {
  available: boolean;
  biometryType: BiometryType;
};

export type BiometricAuthResult = {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
};

export type PermissionStatus = {
  camera: boolean;
  notifications: boolean;
};

const BIO_ENABLED_KEY = "cashier_biometric_enabled_v1";
const BIO_ACCOUNT_KEY = "cashier_biometric_account_v1";
const BIO_ASKED_KEY = "cashier_biometric_asked_v1";
const PERMS_ASKED_KEY = "cashier_permissions_asked_v1";

type CapDevicePlugin = {
  checkBiometric?: () => Promise<BiometricCheckResult>;
  authenticate?: (opts: { reason?: string }) => Promise<BiometricAuthResult>;
  getPermissionStatus?: () => Promise<PermissionStatus>;
  requestPermissions?: () => Promise<PermissionStatus>;
};

type WkDeviceWindow = Window & {
  __cashierDeviceResolve?: (cbId: string, payload: unknown) => void;
  webkit?: {
    messageHandlers?: {
      cashierDevice?: { postMessage: (msg: unknown) => void };
    };
  };
  Capacitor?: {
    Plugins?: {
      CashierDevice?: CapDevicePlugin;
    };
  };
};

let cbSeq = 1;
const pendingCallbacks = new Map<string, (val: unknown) => void>();

function ensureIosResolver(win: WkDeviceWindow) {
  if (!win.__cashierDeviceResolve) {
    win.__cashierDeviceResolve = (cbId: string, payload: unknown) => {
      const resolve = pendingCallbacks.get(cbId);
      if (resolve) {
        pendingCallbacks.delete(cbId);
        resolve(payload);
      }
    };
  }
}

function callIosDevice<T>(action: string, extra?: Record<string, unknown>, timeoutMs = 45_000): Promise<T | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const win = window as WkDeviceWindow;
  const handler = win.webkit?.messageHandlers?.cashierDevice;
  if (!handler) return Promise.resolve(null);
  ensureIosResolver(win);
  const cbId = `cd_${Date.now()}_${cbSeq++}`;
  return new Promise<T | null>((resolve) => {
    const timer = window.setTimeout(() => {
      pendingCallbacks.delete(cbId);
      resolve(null);
    }, timeoutMs);
    pendingCallbacks.set(cbId, (val) => {
      window.clearTimeout(timer);
      resolve(val as T);
    });
    handler.postMessage({ action, cbId, ...(extra ?? {}) });
  });
}

function getAndroidPlugin(): CapDevicePlugin | null {
  if (typeof window === "undefined") return null;
  return (window as WkDeviceWindow).Capacitor?.Plugins?.CashierDevice ?? null;
}

export function isNativeSecuritySupported(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as WkDeviceWindow;
  return Boolean(win.webkit?.messageHandlers?.cashierDevice || win.Capacitor?.Plugins?.CashierDevice);
}

export function getBiometryLabel(type: BiometryType): string {
  if (type === "FACE") return "بصمة الوجه";
  if (type === "FINGERPRINT") return "بصمة الإصبع";
  return "البصمة الحيوية";
}

export function isBiometricEnabled(): boolean {
  try {
    return localStorage.getItem(BIO_ENABLED_KEY) === "1";
  } catch {
    return false;
  }
}

export function getBiometricAccountId(): string | null {
  try {
    return localStorage.getItem(BIO_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function setBiometricEnabled(enabled: boolean, accountId?: string | null): void {
  try {
    localStorage.setItem(BIO_ENABLED_KEY, enabled ? "1" : "0");
    if (enabled && accountId) {
      localStorage.setItem(BIO_ACCOUNT_KEY, accountId);
    } else if (!enabled) {
      localStorage.removeItem(BIO_ACCOUNT_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function wasBiometricAsked(): boolean {
  try {
    return localStorage.getItem(BIO_ASKED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markBiometricAsked(): void {
  try {
    localStorage.setItem(BIO_ASKED_KEY, "1");
  } catch {
    // ignore
  }
}

export function werePermissionsAsked(): boolean {
  try {
    return localStorage.getItem(PERMS_ASKED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markPermissionsAsked(): void {
  try {
    localStorage.setItem(PERMS_ASKED_KEY, "1");
  } catch {
    // ignore
  }
}

export async function checkBiometric(): Promise<BiometricCheckResult> {
  const iosRes = await callIosDevice<BiometricCheckResult>("checkBiometric", undefined, 5_000);
  if (iosRes) return iosRes;

  const cap = getAndroidPlugin();
  if (cap?.checkBiometric) {
    try {
      return await cap.checkBiometric();
    } catch {
      return { available: false, biometryType: "NONE" };
    }
  }

  return { available: false, biometryType: "NONE" };
}

export async function authenticateBiometric(reason: string): Promise<BiometricAuthResult> {
  const iosRes = await callIosDevice<BiometricAuthResult>("authenticate", { reason });
  if (iosRes) return iosRes;

  const cap = getAndroidPlugin();
  if (cap?.authenticate) {
    try {
      return await cap.authenticate({ reason });
    } catch {
      return { ok: false, error: "تعذر التحقق بالبصمة" };
    }
  }

  return { ok: false, error: "البصمة غير مدعومة على هذا الجهاز" };
}

export async function getPermissionStatus(): Promise<PermissionStatus> {
  const iosRes = await callIosDevice<PermissionStatus>("getPermissionStatus", undefined, 5_000);
  if (iosRes) return iosRes;

  const cap = getAndroidPlugin();
  if (cap?.getPermissionStatus) {
    try {
      return await cap.getPermissionStatus();
    } catch {
      // fall through
    }
  }

  const notifications =
    typeof Notification !== "undefined" ? Notification.permission === "granted" : false;
  let camera = false;
  try {
    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      const st = await navigator.permissions.query({ name: "camera" as PermissionName });
      camera = st.state === "granted";
    }
  } catch {
    camera = false;
  }
  return { camera, notifications };
}

export async function requestAllPermissions(): Promise<PermissionStatus> {
  const iosRes = await callIosDevice<PermissionStatus>("requestPermissions");
  if (iosRes) return iosRes;

  const cap = getAndroidPlugin();
  if (cap?.requestPermissions) {
    try {
      return await cap.requestPermissions();
    } catch {
      // fall through
    }
  }

  // Web / Windows EXE fallback
  let notifications = false;
  if (typeof Notification !== "undefined") {
    try {
      const res = await Notification.requestPermission();
      notifications = res === "granted";
    } catch {
      notifications = Notification.permission === "granted";
    }
  }

  let camera = false;
  if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      stream.getTracks().forEach((t) => t.stop());
      camera = true;
    } catch {
      camera = false;
    }
  }

  return { camera, notifications };
}
