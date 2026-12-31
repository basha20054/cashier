"use client";

import { useActionState, useState } from "react";
import ConfirmButton from "@/app/menu/ConfirmButton";
import {
  createMarketer,
  deleteMarketer,
  resetMarketerPassword,
  setMarketerActive,
  updateMarketer,
  type UserFormState,
} from "./actions";

export type MarketerRow = {
  id: string;
  name: string;
  username: string;
  active: boolean;
  grants: string[];
  createdAtLabel: string;
};

const field = "ck-adm-field";

function MarketerCard({ m }: { m: MarketerRow }) {
  const [editing, setEditing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [updateState, updateAction, updating] = useActionState<UserFormState, FormData>(updateMarketer, undefined);
  const [resetState, resetAction, resettingPending] = useActionState<UserFormState, FormData>(resetMarketerPassword, undefined);

  const canAdmin = m.grants.includes("marketer:view_admin");
  const canStaff = m.grants.includes("marketer:view_staff");

  return (
    <div className="ck-card flex flex-col gap-3">
      <div className="ck-adm-card-head flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-sm text-[var(--ck-text)]">{m.name}</b>
            <span className={`ck-badge ${m.active ? "ck-badge--paid" : "ck-badge--unpaid"}`}>
              {m.active ? "نشط" : "موقوف"}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-[var(--ck-text-muted)]">
            <span dir="ltr">{m.username}</span> · أُنشئ {m.createdAtLabel}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
            {canAdmin && <span className="ck-badge ck-badge--info">واجهة المدير</span>}
            {canStaff && <span className="ck-badge ck-badge--info">واجهة الموظف</span>}
            <span className="ck-adm-chip">العرض من تطبيق الجوال (أوفلاين)</span>
          </div>
        </div>

        <div className="ck-adm-card-actions flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setEditing((v) => !v);
              setResetting(false);
            }}
            className="ck-adm-btn ck-adm-btn--sm ck-adm-btn--soft"
          >
            {editing ? "إغلاق" : "تعديل"}
          </button>
          <button
            type="button"
            onClick={() => {
              setResetting((v) => !v);
              setEditing(false);
            }}
            className="ck-adm-btn ck-adm-btn--sm ck-adm-btn--ghost"
          >
            كلمة المرور
          </button>
          <form action={setMarketerActive}>
            <input type="hidden" name="id" value={m.id} />
            <input type="hidden" name="active" value={m.active ? "0" : "1"} />
            <button className={`ck-adm-btn ck-adm-btn--sm ${m.active ? "ck-adm-btn--warn" : "ck-adm-btn--ok"}`}>
              {m.active ? "إيقاف" : "تفعيل"}
            </button>
          </form>
          <form action={deleteMarketer}>
            <input type="hidden" name="id" value={m.id} />
            <ConfirmButton
              message={`هل أنت متأكد من حذف حساب المسوق الميداني «${m.name}»؟`}
              className="ck-adm-btn ck-adm-btn--sm ck-adm-btn--danger"
            >
              حذف
            </ConfirmButton>
          </form>
        </div>
      </div>

      {editing && (
        <form action={updateAction} className="flex flex-col gap-2.5 border-t border-[var(--ck-border)] pt-3">
          <input type="hidden" name="id" value={m.id} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input name="name" defaultValue={m.name} required placeholder="اسم المسوق" className={field} />
            <input name="username" defaultValue={m.username} dir="ltr" required placeholder="username" className={`${field} text-left`} />
          </div>
          <div className="grid grid-cols-1 gap-2 text-xs font-bold text-[var(--ck-text)] sm:grid-cols-2">
            <label className="ck-adm-option items-center">
              <input type="checkbox" name="canViewAdmin" value="1" defaultChecked={canAdmin} className="size-4 shrink-0 accent-[var(--ck-emerald-700)]" />
              <span>دخول كـ مدير (في العرض الوهمي)</span>
            </label>
            <label className="ck-adm-option items-center">
              <input type="checkbox" name="canViewStaff" value="1" defaultChecked={canStaff} className="size-4 shrink-0 accent-[var(--ck-emerald-700)]" />
              <span>دخول كـ موظف (في العرض الوهمي)</span>
            </label>
          </div>
          {updateState?.error && (
            <p className="ck-adm-note ck-adm-note--error">{updateState.error}</p>
          )}
          {updateState?.ok && (
            <p className="ck-adm-note ck-adm-note--ok">تم حفظ تعديلات المسوق ✓</p>
          )}
          <button disabled={updating} className="ck-adm-btn ck-adm-btn--primary ck-adm-btn--block">
            {updating ? "جاري الحفظ..." : "حفظ التعديلات"}
          </button>
        </form>
      )}

      {resetting && (
        <form action={resetAction} className="flex flex-col gap-2 border-t border-[var(--ck-border)] pt-3">
          <input type="hidden" name="id" value={m.id} />
          <div className="ck-adm-row">
            <input
              type="password"
              name="password"
              dir="ltr"
              minLength={8}
              required
              placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)"
              className={`${field} ck-adm-grow text-left`}
            />
            <button disabled={resettingPending} className="ck-adm-btn ck-adm-btn--primary">
              {resettingPending ? "جاري التحديث..." : "تعيين كلمة المرور"}
            </button>
          </div>
          {resetState?.error && (
            <p className="ck-adm-note ck-adm-note--error">{resetState.error}</p>
          )}
          {resetState?.ok && (
            <p className="ck-adm-note ck-adm-note--ok">
              تم إعادة تعيين كلمة المرور وتسجيل خروج الجلسات السابقة ✓
            </p>
          )}
        </form>
      )}
    </div>
  );
}

export default function MarketersSection({ marketers }: { marketers: MarketerRow[] }) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(createMarketer, undefined);

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="ck-card flex flex-col gap-3">
        <div>
          <h2 className="text-base font-black text-[var(--ck-text)]">إضافة مسوق ميداني جديد</h2>
          <p className="text-xs leading-6 text-[var(--ck-text-muted)]">
            يدخل المسوق الميداني على تطبيق الجوال ويعرض كل أنواع الخدمات ببيانات وهمية محفوظة على جواله وبدون إنترنت، بدون أي وصول لحسابات المشتركين.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input name="name" required placeholder="اسم المسوق الميداني" className={field} />
          <input name="username" dir="ltr" required placeholder="اسم المستخدم (إنجليزي)" className={`${field} text-left`} />
          <input name="password" type="password" dir="ltr" minLength={8} required placeholder="كلمة المرور (8 أحرف+)" className={`${field} text-left`} />
        </div>

        <div className="grid grid-cols-1 gap-2 text-xs font-bold text-[var(--ck-text)] sm:grid-cols-2">
          <label className="ck-adm-option items-center">
            <input type="checkbox" name="canViewAdmin" value="1" defaultChecked className="size-4 shrink-0 accent-[var(--ck-emerald-700)]" />
            <span>السماح بواجهة المدير (عرض وهمي)</span>
          </label>
          <label className="ck-adm-option items-center">
            <input type="checkbox" name="canViewStaff" value="1" defaultChecked className="size-4 shrink-0 accent-[var(--ck-emerald-700)]" />
            <span>السماح بواجهة الموظف (عرض وهمي)</span>
          </label>
        </div>

        {state?.error && (
          <p role="alert" className="ck-adm-note ck-adm-note--error">{state.error}</p>
        )}
        {state?.ok && (
          <p role="status" className="ck-adm-note ck-adm-note--ok">
            تم إنشاء حساب المسوق الميداني بحساب عرض وهمي معزول بنجاح ✓
          </p>
        )}

        <button disabled={pending} className="ck-adm-btn ck-adm-btn--primary ck-adm-btn--block min-h-11 text-sm">
          {pending ? "جاري الإنشاء..." : "+ إنشاء حساب مسوق ميداني"}
        </button>
      </form>

      <div className="ck-section-head">
        <h3 className="ck-section-title">حسابات المسوقين الميدانيين</h3>
        <span className="text-xs text-[var(--ck-text-muted)]">{marketers.length} مسوق</span>
      </div>

      {marketers.length === 0 ? (
        <div className="ck-card text-center text-sm font-bold text-[var(--ck-text-muted)]">
          لا يوجد مسوقون ميدانيون بعد. أضف أول مسوق من النموذج بالأعلى.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {marketers.map((m) => (
            <MarketerCard key={m.id} m={m} />
          ))}
        </div>
      )}
    </div>
  );
}
