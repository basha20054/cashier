import React, { useEffect, useRef, useState } from "react";
import type { LocalAccount } from "../types";
import {
  authenticateBiometric,
  getBiometryLabel,
  markBiometricAsked,
  markPermissionsAsked,
  requestAllPermissions,
  setBiometricEnabled,
  type BiometryType,
  type PermissionStatus,
} from "../deviceSecurity";

function FaceIdIcon({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 3H5a2 2 0 0 0-2 2v2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <path d="M17 21h2a2 2 0 0 0 2-2v-2" />
      <path d="M9 9.5v1" />
      <path d="M15 9.5v1" />
      <path d="M12 9.5v3.5h-1" />
      <path d="M9.5 15.5a3.5 3.5 0 0 0 5 0" />
    </svg>
  );
}

function FingerprintIcon({ size = 38 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" />
      <path d="M14 13.12c0 2.38 0 6.38-1 8.88" />
      <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" />
      <path d="M2 12a10 10 0 0 1 18-6" />
      <path d="M2 16h.01" />
      <path d="M21.8 16c.2-2 .131-5.354 0-6" />
      <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" />
      <path d="M8.65 22c.21-.66.45-1.32.57-2" />
      <path d="M9 6.8a6 6 0 0 1 9 5.2v2" />
    </svg>
  );
}

function ShieldIcon({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function CameraIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function BellIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function BiometryGlyph({ type, size }: { type: BiometryType; size?: number }) {
  return type === "FINGERPRINT" ? <FingerprintIcon size={size} /> : <FaceIdIcon size={size} />;
}

export function PostLoginSetupSheet({
  accountId,
  initialStep,
  initialPermissions,
  biometryType,
  showBiometricStep,
  onPermissionsUpdated,
  onBiometricEnabled,
  onDone,
}: {
  accountId: string;
  initialStep: "PERMISSIONS" | "BIOMETRIC";
  initialPermissions: PermissionStatus;
  biometryType: BiometryType;
  showBiometricStep: boolean;
  onPermissionsUpdated: (status: PermissionStatus) => void;
  onBiometricEnabled: () => void;
  onDone: () => void;
}) {
  const [step, setStep] = useState<"PERMISSIONS" | "BIOMETRIC">(initialStep);
  const [perms, setPerms] = useState<PermissionStatus>(initialPermissions);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const bioLabel = getBiometryLabel(biometryType);
  const hasTwoSteps = initialStep === "PERMISSIONS" && showBiometricStep;

  const advanceAfterPermissions = () => {
    markPermissionsAsked();
    setMsg(null);
    if (showBiometricStep) {
      setStep("BIOMETRIC");
    } else {
      onDone();
    }
  };

  const handleGrantPermissions = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const next = await requestAllPermissions();
      setPerms(next);
      onPermissionsUpdated(next);
      markPermissionsAsked();
      if (showBiometricStep) {
        setStep("BIOMETRIC");
      } else {
        onDone();
      }
    } catch {
      setMsg({ type: "err", text: "تعذر طلب الأذونات، يمكنك تفعيلها لاحقاً من إعدادات الجهاز." });
    } finally {
      setBusy(false);
    }
  };

  const handleEnableBiometric = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await authenticateBiometric(`تفعيل الدخول عبر ${bioLabel}`);
      if (res.ok) {
        setBiometricEnabled(true, accountId);
        markBiometricAsked();
        onBiometricEnabled();
        onDone();
      } else if (!res.cancelled) {
        setMsg({ type: "err", text: res.error || `تعذر تفعيل ${bioLabel}` });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSkipBiometric = () => {
    markBiometricAsked();
    onDone();
  };

  return (
    <div className="ck-sec-overlay" role="dialog" aria-modal="true">
      <div className="ck-sec-card">
        {hasTwoSteps && (
          <div className="ck-sec-steps" aria-hidden="true">
            <i className={step === "PERMISSIONS" ? "is-on" : ""} />
            <i className={step === "BIOMETRIC" ? "is-on" : ""} />
          </div>
        )}

        {step === "PERMISSIONS" ? (
          <>
            <div className="ck-sec-emblem">
              <ShieldIcon />
            </div>
            <h2 className="ck-sec-title">تفعيل أذونات التطبيق</h2>
            <p className="ck-sec-sub">
              لتجربة سلسة بدون انقطاع، اسمح للتطبيق بالوصول إلى الميزات الأساسية التالية:
            </p>

            <div className="ck-perm-list">
              <div className="ck-perm-row">
                <span className={`ck-perm-row__icon${perms.camera ? " is-ok" : ""}`}>
                  <CameraIcon />
                </span>
                <div className="ck-perm-row__body">
                  <div className="ck-perm-row__title">الكاميرا</div>
                  <div className="ck-perm-row__desc">لمسح الباركود وتسجيل المبيعات بسرعة</div>
                </div>
                <span className={`ck-perm-badge${perms.camera ? " is-ok" : ""}`}>
                  {perms.camera ? "مفعّل" : "مطلوب"}
                </span>
              </div>

              <div className="ck-perm-row">
                <span className={`ck-perm-row__icon${perms.notifications ? " is-ok" : ""}`}>
                  <BellIcon />
                </span>
                <div className="ck-perm-row__body">
                  <div className="ck-perm-row__title">الإشعارات</div>
                  <div className="ck-perm-row__desc">لقبول/رفض الإيصالات والتحديثات والتذكيرات</div>
                </div>
                <span className={`ck-perm-badge${perms.notifications ? " is-ok" : ""}`}>
                  {perms.notifications ? "مفعّل" : "مطلوب"}
                </span>
              </div>
            </div>

            {msg && <div className={`ck-sec-msg${msg.type === "ok" ? " is-ok" : ""}`}>{msg.text}</div>}

            <div className="ck-sec-actions">
              <button
                type="button"
                className="ck-btn ck-btn--primary"
                disabled={busy}
                onClick={handleGrantPermissions}
              >
                {busy ? "جاري التفعيل..." : "السماح وتفعيل الآن"}
              </button>
              <button type="button" className="ck-sec-skip" disabled={busy} onClick={advanceAfterPermissions}>
                لاحقاً
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="ck-sec-emblem">
              <BiometryGlyph type={biometryType} />
            </div>
            <h2 className="ck-sec-title">فتح التطبيق بـ{bioLabel}؟</h2>
            <p className="ck-sec-sub">
              يدعم جهازك {bioLabel}. فعّلها الآن لفتح حسابك فوراً بأمان دون إعادة كتابة كلمة المرور في كل مرة.
            </p>

            {msg && <div className={`ck-sec-msg${msg.type === "ok" ? " is-ok" : ""}`}>{msg.text}</div>}

            <div className="ck-sec-actions">
              <button
                type="button"
                className="ck-btn ck-btn--primary"
                disabled={busy}
                onClick={handleEnableBiometric}
              >
                {busy ? "جاري التحقق..." : `نعم، تفعيل ${bioLabel}`}
              </button>
              <button type="button" className="ck-sec-skip" disabled={busy} onClick={handleSkipBiometric}>
                ليس الآن
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function BiometricLockScreen({
  account,
  biometryType,
  onUnlocked,
  onUsePassword,
}: {
  account: LocalAccount;
  biometryType: BiometryType;
  onUnlocked: () => void;
  onUsePassword: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoTriedRef = useRef(false);

  const bioLabel = getBiometryLabel(biometryType);
  const initial = (account.ownerName.trim().charAt(0) || "م").toUpperCase();

  const tryUnlock = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await authenticateBiometric(`فتح حساب ${account.shopName}`);
      if (res.ok) {
        onUnlocked();
        return;
      }
      if (res.error) {
        setError(res.cancelled ? `اضغط للمحاولة مجدداً باستخدام ${bioLabel}` : res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (autoTriedRef.current) return;
    autoTriedRef.current = true;
    const t = window.setTimeout(() => {
      void tryUnlock();
    }, 260);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="ck-lock-screen ck-glass" role="dialog" aria-modal="true">
      <div className="ck-glass__glow" aria-hidden="true"><i /><i /></div>
      <div className="ck-lock-card">
        <div className="ck-auth__logo" style={{ margin: "0 auto" }}>
          <img src="./logo.png" alt="كاشير" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </div>

        <div className="ck-lock-user">
          <span className="ck-lock-user__av">{initial}</span>
          <span>{account.ownerName}</span>
        </div>

        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--ck-text-muted)" }}>
          {account.shopName}
        </div>

        <button
          type="button"
          className="ck-lock-bio-btn"
          disabled={busy}
          onClick={() => void tryUnlock()}
          aria-label={`فتح التطبيق باستخدام ${bioLabel}`}
        >
          <BiometryGlyph type={biometryType} size={42} />
        </button>

        <h2 className="ck-sec-title" style={{ fontSize: 17 }}>
          {busy ? "جاري التحقق..." : `افتح التطبيق بـ${bioLabel}`}
        </h2>
        <p className="ck-sec-sub" style={{ marginBottom: 14 }}>
          {error || "حسابك محمي. استخدم البصمة للمتابعة فوراً."}
        </p>

        <div className="ck-sec-actions">
          <button
            type="button"
            className="ck-btn ck-btn--primary"
            disabled={busy}
            onClick={() => void tryUnlock()}
          >
            {busy ? "جاري التحقق..." : `المحاولة بـ${bioLabel}`}
          </button>
          <button type="button" className="ck-sec-skip" onClick={onUsePassword}>
            الدخول بكلمة المرور
          </button>
        </div>
      </div>
    </div>
  );
}
