"use client";

import { useActionState } from "react";
import ConfirmButton from "@/app/menu/ConfirmButton";
import { deleteNoticeAction, sendNoticeAction, type NoticeFormState } from "./notice-actions";

export type AdminNoticeRow = {
  id: string;
  kind: "UPDATE" | "INFO" | "WARNING";
  title: string;
  body: string;
  link: string | null;
  createdAtLabel: string;
  targetLabel: string;
};

const KIND_LABEL: Record<AdminNoticeRow["kind"], string> = {
  UPDATE: "تحديث جديد",
  INFO: "رسالة",
  WARNING: "تنبيه",
};
const KIND_BADGE: Record<AdminNoticeRow["kind"], string> = {
  UPDATE: "ck-badge--info",
  INFO: "ck-badge--paid",
  WARNING: "ck-badge--awaiting",
};

export default function NoticesSection({ notices, shops }: { notices: AdminNoticeRow[]; shops: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<NoticeFormState, FormData>(sendNoticeAction, null);

  return (
    <div className="flex flex-col gap-3">
      <form key={state?.ok ? `sent-${notices.length}` : "form"} action={action} className="ck-card flex flex-col gap-3">
        <div>
          <h2 className="ck-adm-title text-base font-extrabold">إرسال إشعار للمشتركين</h2>
          <p className="ck-adm-muted text-xs leading-6">
            بيظهر بجرس الإشعارات في الموقع والتطبيق (أندرويد وآيفون والكمبيوتر) لما يكون فيه إنترنت، وبيطلع كتنبيه أول ما
            يفتحوا التطبيق.
          </p>
        </div>
        <div className="ck-adm-row">
          <select name="kind" defaultValue="UPDATE" aria-label="نوع الإشعار" className="ck-adm-field ck-adm-half sm:w-auto">
            <option value="UPDATE">تحديث جديد للتطبيق</option>
            <option value="INFO">رسالة عامة</option>
            <option value="WARNING">تنبيه مهم</option>
          </select>
          <select name="target" defaultValue="ALL" aria-label="لمين" className="ck-adm-field ck-adm-half sm:w-auto">
            <option value="ALL">كل المحلات</option>
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <input name="title" required maxLength={80} placeholder="العنوان (مثال: نزل تحديث جديد، نزّله هلق)" aria-label="العنوان" className="ck-adm-field" />
        <textarea
          name="body"
          maxLength={500}
          rows={3}
          placeholder="التفاصيل (اختياري)"
          aria-label="التفاصيل"
          className="ck-adm-field"
          style={{ resize: "vertical", lineHeight: 1.7 }}
        />
        <input name="link" type="url" dir="ltr" placeholder="رابط التنزيل أو التفاصيل (اختياري، https://...)" aria-label="الرابط" className="ck-adm-field text-left" />
        {state?.error && <p role="alert" className="ck-adm-note ck-adm-note--error">{state.error}</p>}
        {state?.ok && <p role="status" className="ck-adm-note ck-adm-note--ok">{state.ok}</p>}
        <button disabled={pending} className="ck-adm-btn ck-adm-btn--primary ck-adm-btn--block min-h-11 text-sm">
          {pending ? "جاري الإرسال..." : "إرسال الإشعار"}
        </button>
      </form>

      <div className="ck-card flex flex-col gap-2">
        <h3 className="ck-adm-title text-sm font-black">الإشعارات المرسلة ({notices.length})</h3>
        {notices.length === 0 && <p className="ck-adm-muted text-xs">ما في إشعارات مرسلة لسا.</p>}
        {notices.map((n) => (
          <div key={n.id} className="ck-adm-box flex flex-col gap-1.5 p-3">
            <div className="ck-adm-card-head flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`ck-badge ${KIND_BADGE[n.kind]}`}>{KIND_LABEL[n.kind]}</span>
                  <b className="ck-adm-title text-sm">{n.title}</b>
                </div>
                {n.body && <p className="ck-adm-muted mt-1 whitespace-pre-wrap break-words text-xs leading-6">{n.body}</p>}
                {n.link && (
                  <a href={n.link} target="_blank" rel="noreferrer" dir="ltr" className="mt-1 block truncate text-xs font-bold text-[var(--ck-emerald-700)]">
                    {n.link}
                  </a>
                )}
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <span className="ck-adm-chip">{n.targetLabel}</span>
                  <span className="ck-adm-chip" dir="ltr">{n.createdAtLabel}</span>
                </div>
              </div>
              <form action={deleteNoticeAction} className="ck-adm-card-actions">
                <input type="hidden" name="id" value={n.id} />
                <ConfirmButton message={`حذف الإشعار «${n.title}»؟ بيختفي من عند المشتركين.`} className="ck-adm-btn ck-adm-btn--sm ck-adm-btn--danger">
                  حذف
                </ConfirmButton>
              </form>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
