"use client";
import { useEffect, useRef, useState } from "react";

type DetectedCode = { rawValue?: string };
type DetectorLike = { detect: (src: HTMLVideoElement) => Promise<DetectedCode[]> };
type DetectorCtor = new (opts: { formats: string[] }) => DetectorLike;

export default function BarcodeScanButton({
  onDetected,
  label = "مسح باركود",
}: {
  onDetected: (code: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;

    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      Promise.resolve().then(() => {
        if (!cancelled) setErr("المسح بالكاميرا غير مدعوم في هذا المتصفح؛ اكتب الرقم أو استخدم قارئ الباركود.");
      });
      return () => {
        cancelled = true;
      };
    }

    const detector = new Ctor({ formats: ["ean_13", "ean_8", "code_128", "upc_a", "upc_e", "qr_code"] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }
        timer = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const raw = codes[0]?.rawValue?.trim();
            if (raw) {
              onDetected(raw);
              setOpen(false);
            }
          } catch {
            // ignore frame detection error
          }
        }, 350);
      })
      .catch(() => {
        if (!cancelled) setErr("تعذّر فتح الكاميرا — تأكد من إعطاء صلاحية الكاميرا.");
      });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onDetected]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setErr("");
          setOpen(true);
        }}
        className="min-h-11 shrink-0 rounded-xl border border-[#4d56a7] bg-[#eef0fa] px-3 text-xs font-bold text-[#4d56a7]"
      >
        {label}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="ck-card flex w-full max-w-sm flex-col gap-3">
            <div className="flex items-center justify-between">
              <b className="text-sm text-[#1b1f3b]">وجّه الكاميرا نحو الباركود</b>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-[#e3e6f2] px-2.5 py-1 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
            {err ? (
              <p className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">{err}</p>
            ) : (
              <video ref={videoRef} playsInline muted className="h-56 w-full rounded-xl bg-black object-cover" />
            )}
          </div>
        </div>
      )}
    </>
  );
}
