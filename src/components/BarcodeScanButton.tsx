"use client";
import { useEffect, useRef, useState } from "react";

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1200;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
    setTimeout(() => ctx.close().catch(() => {}), 200);
  } catch {
    // Ignore audio errors
  }
}

export default function BarcodeScanButton({
  onDetected,
  label = "مسح باركود",
}: {
  onDetected: (code: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let controls: { stop: () => void } | null = null;
    let localStream: MediaStream | null = null;

    if (!navigator.mediaDevices?.getUserMedia) {
      Promise.resolve().then(() => {
        if (!cancelled) setErr("الكاميرا تتطلب اتصال HTTPS أو متصفحاً حديثاً.");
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
        let handled = false;
        controls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
          if (cancelled || handled || !result) return;
          const code = result.getText().trim();
          if (code) {
            handled = true;
            navigator.vibrate?.(70);
            playBeep();
            onDetectedRef.current(code);
            setOpen(false);
          }
        });
      } catch {
        if (!cancelled) {
          setErr("تعذّر فتح الكاميرا — تأكد من إعطاء صلاحية الكاميرا للتطبيق.");
        }
      }
    })();

    return () => {
      cancelled = true;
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
  }, [open]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] as unknown as MediaTrackConstraintSet[] });
      setTorchOn(next);
    } catch {
      // Torch not supported on this device
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setErr("");
          setOpen(true);
        }}
        className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[#4d56a7] bg-[#eef0fa] px-3 text-xs font-bold text-[#4d56a7] active:scale-[0.98]"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
          <path d="M7 8v8M11 8v8M14 8v8M17 8v8" />
        </svg>
        <span>{label}</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="ck-card flex w-full max-w-sm flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <b className="text-sm text-[#1b1f3b]">وجّه الكاميرا نحو الباركود</b>
              <div className="flex items-center gap-1.5">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      torchOn ? "border-[#e87744] bg-[#fff0ea] text-[#c95224]" : "border-[#e3e6f2]"
                    }`}
                  >
                    فلاش
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-[#e3e6f2] px-2.5 py-1 text-xs font-bold"
                >
                  إغلاق
                </button>
              </div>
            </div>

            {err ? (
              <p className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">{err}</p>
            ) : (
              <div className="relative overflow-hidden rounded-xl bg-black">
                <video ref={videoRef} playsInline muted autoPlay className="h-60 w-full object-cover" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-28 w-56 rounded-xl border-2 border-[#ff9665] shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                </div>
              </div>
            )}

            <p className="text-center text-[11px] text-[#646b8c]">
              يدعم الباركود العادي (EAN-13 / Code-128 / UPC) وQR على الأندرويد والآيفون
            </p>
          </div>
        </div>
      )}
    </>
  );
}
