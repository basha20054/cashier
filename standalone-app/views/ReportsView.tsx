import React, { useEffect, useState } from "react";
import { EXPORT_TYPES, type ExportType } from "../../src/lib/export-types";
import { downloadReport } from "../excel";
import { addDaysYmd, todayYmd } from "../store";

type Notice = { ok: boolean; text: string } | null;

function useReport(token: string | null | undefined, pendingCount: number) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const run = async (key: string, type: ExportType, from: string, to: string) => {
    if (busy) return;
    if (to < from) return setNotice({ ok: false, text: "تاريخ النهاية لازم يكون بعد تاريخ البداية" });
    if (addDaysYmd(from, 366) < to) return setNotice({ ok: false, text: "أطول فترة سنة وحدة" });
    setBusy(key);
    setNotice(null);
    const res = await downloadReport(token, type, from, to);
    const waiting = res.ok && pendingCount > 0 ? ` انتبه: ${pendingCount} حركة لسا ما وصلت السيرفر ومش موجودة بالملف.` : "";
    setNotice({ ok: res.ok, text: res.text + waiting });
    setBusy(null);
  };
  return { busy, notice, run };
}

function ReportNotice({ notice }: { notice: Notice }) {
  if (!notice) return null;
  return <p role={notice.ok ? "status" : "alert"} className={`ck-report-note ${notice.ok ? "is-ok" : ""}`}>{notice.text}</p>;
}

/** The website's "export this period" button on the invoices screen */
export function ExportPeriodButton({ token, pendingCount, from, to }: { token: string | null | undefined; pendingCount: number; from: string; to: string }) {
  const { busy, notice, run } = useReport(token, pendingCount);
  return (
    <>
      <button type="button" disabled={!!busy} onClick={() => void run("period", "full", from, to)} className="ck-btn ck-report-period">
        {busy ? "جارٍ تجهيز الملف..." : "تصدير هذه الفترة إلى Excel"}
      </button>
      <ReportNotice notice={notice} />
    </>
  );
}

/** Same reports and files as the website's reports page */
export default function ReportsView({ token, pendingCount }: { token: string | null | undefined; pendingCount: number }) {
  const today = todayYmd();
  const monthStart = today.slice(0, 8) + "01";
  const [type, setType] = useState<ExportType>("full");
  const [from, setFrom] = useState(addDaysYmd(today, -6));
  const [to, setTo] = useState(today);
  const { busy, notice, run } = useReport(token, pendingCount);

  // Opened from a button far down the "More" screen
  useEffect(() => window.scrollTo(0, 0), []);

  const quick: { label: string; type: ExportType; from: string }[] = [
    { label: "فواتير اليوم", type: "invoices", from: today },
    { label: "مبيعات هذا الشهر", type: "sales", from: monthStart },
    { label: "تقرير شامل لهذا الشهر", type: "full", from: monthStart },
    { label: "تقرير شامل لمدة سنة كاملة", type: "full", from: addDaysYmd(today, -364) },
  ];

  return (
    <div className="ck-stack">
      <ReportNotice notice={notice} />
      {quick.map((q) => (
        <button
          key={q.label}
          type="button"
          disabled={!!busy}
          onClick={() => void run(q.label, q.type, q.from, today)}
          className="ck-card ck-card--interactive"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%", textAlign: "start", fontWeight: 800 }}
        >
          <span>{q.label}</span>
          <span aria-hidden="true">{busy === q.label ? "..." : "⬇"}</span>
        </button>
      ))}
      <form
        className="ck-card ck-stack ck-stack-sm ck-report-form"
        onSubmit={(e) => {
          e.preventDefault();
          void run("custom", type, from, to);
        }}
      >
        <b style={{ fontSize: 14 }}>تقرير مخصص</b>
        <select aria-label="نوع التقرير" value={type} onChange={(e) => setType(e.target.value as ExportType)} className="ck-input">
          {Object.entries(EXPORT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div className="ck-report-form__dates">
          <label>من<input type="date" required dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} className="ck-input" /></label>
          <label>إلى<input type="date" required dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} className="ck-input" /></label>
        </div>
        <button type="submit" disabled={!!busy} className="ck-btn ck-btn--primary">
          {busy === "custom" ? "جارٍ تجهيز الملف..." : "تنزيل ملف Excel"}
        </button>
      </form>
    </div>
  );
}
