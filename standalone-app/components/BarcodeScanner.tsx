import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1200;
    gain.gain.value = 0.09;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    window.setTimeout(() => ctx.close().catch(() => {}), 200);
  } catch {
    // Ignore audio errors
  }
}

export type ScanFeedback = {
  ok: boolean;
  text: string;
  itemName?: string;
  code?: string;
  onIncrement?: () => void;
};

type LastAddedItem = {
  code: string;
  name: string;
  count: number;
  onIncrement: () => void;
};

export function BarcodeScanButton({
  onDetected,
  continuous = false,
  label = "باركود",
  title = "مسح الباركود",
  compact = false,
}: {
  onDetected: (code: string) => ScanFeedback | void;
  continuous?: boolean;
  label?: string;
  title?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scanCount, setScanCount] = useState(0);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const [lastAdded, setLastAdded] = useState<LastAddedItem | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onDetectedRef = useRef(onDetected);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const feedbackTimerRef = useRef<number | null>(null);

  const showTimedFeedback = (next: ScanFeedback, durationMs = 2600) => {
    setFeedback(next);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, durationMs);
  };

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let controls: { stop: () => void } | null = null;
    let localStream: MediaStream | null = null;
    lastScanRef.current = { code: "", at: 0 };

    if (!navigator.mediaDevices?.getUserMedia) {
      Promise.resolve().then(() => {
        if (!cancelled) setErr("الكاميرا غير متاحة أو تحتاج صلاحية الوصول في إعدادات الجهاز.");
      });
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (cancelled || !videoRef.current) return;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStream = stream;

        const videoTrack = stream.getVideoTracks()[0];
        trackRef.current = videoTrack ?? null;
        if (videoTrack && typeof videoTrack.getCapabilities === "function") {
          const caps = videoTrack.getCapabilities() as { torch?: boolean };
          if (caps.torch) setTorchSupported(true);
        }

        const reader = new BrowserMultiFormatReader();
        let singleHandled = false;

        controls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
          if (cancelled || !result) return;
          const code = result.getText().trim();
          if (!code) return;

          if (!continuous) {
            if (singleHandled) return;
            singleHandled = true;
            navigator.vibrate?.(70);
            playBeep();
            onDetectedRef.current(code);
            setOpen(false);
            return;
          }

          // Continuous mode: NEVER auto-close camera; enforce short cooldown per code
          const now = Date.now();
          if (lastScanRef.current.code === code && now - lastScanRef.current.at < 1400) {
            return;
          }
          if (now - lastScanRef.current.at < 650) {
            return;
          }
          lastScanRef.current = { code, at: now };

          navigator.vibrate?.(60);
          playBeep();
          const res = onDetectedRef.current(code);
          setScanCount((c) => c + 1);
          if (res) {
            showTimedFeedback(res, 2600);
            if (res.ok && res.onIncrement) {
              const itemKey = res.code || code;
              const itemName = res.itemName || res.text.replace(/^تمت إضافة:\s*/, "");
              const inc = res.onIncrement;
              setLastAdded((prev) =>
                prev && prev.code === itemKey
                  ? { ...prev, count: prev.count + 1, name: itemName, onIncrement: inc }
                  : { code: itemKey, name: itemName, count: 1, onIncrement: inc },
              );
            }
          } else {
            showTimedFeedback({ ok: true, text: `تم المسح: ${code}` }, 2600);
          }
        });
      } catch {
        if (!cancelled) {
          setErr("تعذّر فتح الكاميرا — تأكد من إعطاء صلاحية الكاميرا للتطبيق من إعدادات الجوال.");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
      setTorchSupported(false);
      setTorchOn(false);
      trackRef.current = null;
      try {
        controls?.stop();
      } catch {
        // ignore
      }
      if (localStream) {
        localStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [open, continuous]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next }] as unknown as MediaTrackConstraintSet[],
      });
      setTorchOn(next);
    } catch {
      // Torch not supported
    }
  };

  const closeScanner = () => {
    setOpen(false);
    setFeedback(null);
    setLastAdded(null);
    setErr("");
  };

  const handleIncrementLast = () => {
    if (!lastAdded) return;
    navigator.vibrate?.(45);
    playBeep();
    lastAdded.onIncrement();
    setScanCount((c) => c + 1);
    setLastAdded((prev) => (prev ? { ...prev, count: prev.count + 1 } : null));
    showTimedFeedback({ ok: true, text: `تمت إضافة: ${lastAdded.name}` }, 2400);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setErr("");
          setFeedback(null);
          setLastAdded(null);
          setScanCount(0);
          setOpen(true);
        }}
        aria-label={title}
        style={{
          minHeight: compact ? 42 : 44,
          padding: compact ? "0 10px" : "0 12px",
          borderRadius: 12,
          border: "1px solid var(--ck-border)",
          background: "var(--ck-emerald-50)",
          color: "var(--ck-accent)",
          fontWeight: 800,
          fontSize: 12,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          flexShrink: 0,
          whiteSpace: "nowrap",
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
          <path d="M7 12h10M8 8v8M12 8v8M16 8v8" />
        </svg>
        {label && <span>{label}</span>}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              background: "#000",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Top bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                padding: "calc(var(--ck-safe-top) + 12px) 16px 12px",
                background: "rgba(0,0,0,0.65)",
                color: "#fff",
                zIndex: 2,
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 900 }}>{title}</div>
                {continuous && (
                  <div style={{ fontSize: 11, opacity: 0.85 }}>
                    وضع المسح المتواصل · تم المسح: {scanCount}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    style={{
                      minHeight: 38,
                      padding: "0 12px",
                      borderRadius: 999,
                      border: "1px solid rgba(255,255,255,0.35)",
                      background: torchOn ? "#f59e0b" : "rgba(255,255,255,0.16)",
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {torchOn ? "إطفاء الضوء" : "فلاش"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeScanner}
                  style={{
                    minHeight: 38,
                    padding: "0 14px",
                    borderRadius: 999,
                    border: 0,
                    background: "#ef4444",
                    color: "#fff",
                    fontSize: 13,
                    fontWeight: 900,
                  }}
                >
                  إغلاق
                </button>
              </div>
            </div>

            {/* Camera viewport */}
            <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />

              {!err && (
                <div
                  style={{
                    position: "absolute",
                    width: "76%",
                    maxWidth: 320,
                    height: 170,
                    borderRadius: 20,
                    border: feedback
                      ? feedback.ok
                        ? "3px solid #10b981"
                        : "3px solid #ef4444"
                      : "3px solid rgba(4, 194, 151, 0.9)",
                    boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.35)",
                    pointerEvents: "none",
                    transition: "border-color 180ms ease",
                  }}
                />
              )}

              {feedback && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    position: "absolute",
                    top: 16,
                    left: 16,
                    right: 16,
                    padding: "12px 16px",
                    borderRadius: 16,
                    background: feedback.ok ? "rgba(16, 185, 129, 0.94)" : "rgba(239, 68, 68, 0.94)",
                    border: "1px solid rgba(255,255,255,0.28)",
                    color: "#fff",
                    fontSize: 14,
                    fontWeight: 900,
                    textAlign: "center",
                    boxShadow: "0 10px 26px rgba(0,0,0,0.42)",
                    backdropFilter: "blur(12px)",
                    WebkitBackdropFilter: "blur(12px)",
                    pointerEvents: "none",
                  }}
                >
                  {feedback.ok ? "✓ " : "⚠ "}
                  {feedback.text}
                </div>
              )}

              {continuous && lastAdded && !err && (
                <div
                  style={{
                    position: "absolute",
                    bottom: 18,
                    left: 16,
                    right: 16,
                    padding: "12px 14px",
                    borderRadius: 18,
                    background: "rgba(10, 28, 32, 0.84)",
                    border: "1px solid rgba(45, 212, 191, 0.4)",
                    boxShadow: "0 12px 28px rgba(0,0,0,0.48)",
                    backdropFilter: "blur(16px)",
                    WebkitBackdropFilter: "blur(16px)",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 10, opacity: 0.78, fontWeight: 700 }}>
                      آخر صنف ممسوح · الكمية: {lastAdded.count}
                    </div>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 900,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {lastAdded.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleIncrementLast}
                    style={{
                      minHeight: 44,
                      padding: "0 16px",
                      borderRadius: 12,
                      border: "1px solid rgba(255,255,255,0.22)",
                      background: "linear-gradient(135deg, #10b981, #0d9488)",
                      color: "#fff",
                      fontSize: 14,
                      fontWeight: 900,
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      boxShadow: "0 6px 16px rgba(16, 185, 129, 0.35)",
                    }}
                  >
                    + تزويد
                  </button>
                </div>
              )}

              {err && (
                <div
                  style={{
                    position: "absolute",
                    insetInline: 24,
                    padding: 18,
                    borderRadius: 16,
                    background: "rgba(20,20,20,0.92)",
                    border: "1px solid rgba(239,68,68,0.5)",
                    color: "#fff",
                    textAlign: "center",
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  {err}
                </div>
              )}
            </div>

            {continuous && !err && (
              <div
                style={{
                  padding: "10px 16px calc(var(--ck-safe-bottom) + 12px)",
                  background: "rgba(0,0,0,0.72)",
                  color: "rgba(255,255,255,0.85)",
                  fontSize: 12,
                  fontWeight: 700,
                  textAlign: "center",
                }}
              >
                وجّه الكاميرا نحو الباركود — تبقى الكاميرا مفتوحة حتى تضغط &quot;إغلاق&quot;
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
