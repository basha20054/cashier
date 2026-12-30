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

export type BranchOption = {
  id: string;
  name: string;
};

const field = "min-h-10 rounded-xl border border-[var(--ck-border)] bg-white px-3 text-xs";

function MarketerCard({
  m,
  branches,
}: {
  m: MarketerRow;
  branches: BranchOption[];
}) {
  const [editing, setEditing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [updateState, updateAction, updating] = useActionState<UserFormState, FormData>(updateMarketer, undefined);
  const [resetState, resetAction, resettingPending] = useActionState<UserFormState, FormData>(resetMarketerPassword, undefined);

  const canAdmin = m.grants.includes("marketer:view_admin");
  const canStaff = m.grants.includes("marketer:view_staff");
  const allBranches = m.grants.includes("marketer:all_branches");
  const assignedIds = m.grants
    .filter((g) => g.startsWith("branch:"))
    .map((g) => g.slice(7));
  const [accessMode, setAccessMode] = useState<"ALL" | "SELECTED">(allBranches ? "ALL" : "SELECTED");

  return (
    <div className="ck-card flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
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
            <span className="rounded-lg bg-[var(--ck-emerald-50)] px-2 py-0.5 text-[var(--ck-accent)]">
              {allBranches ? "جميع المنشآت" : `${assignedIds.length} منشأة مخصصة`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setEditing((v) => !v);
              setResetting(false);
            }}
            className="min-h-9 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-emerald-50)] px-3 text-xs font-bold text-[var(--ck-accent)]"
          >
            {editing ? "إغلاق" : "تعديل"}
          </button>
          <button
            type="button"
            onClick={() => {
              setResetting((v) => !v);
              setEditing(false);
            }}
            className="min-h-9 rounded-xl border border-[var(--ck-border)] bg-white px-3 text-xs font-bold text-[var(--ck-text)]"
          >
            كلمة المرور
          </button>
          <form action={setMarketerActive}>
            <input type="hidden" name="id" value={m.id} />
            <input type="hidden" name="active" value={m.active ? "0" : "1"} />
            <button
              className={`min-h-9 rounded-xl border px-3 text-xs font-bold ${
                m.active
                  ? "border-[#ffc7ad] bg-[#fff0ea] text-[#c95224]"
                  : "border-[#a9e5d7] bg-[#e8faf5] text-[#0b888f]"
              }`}
            >
              {m.active ? "إيقاف" : "تفعيل"}
            </button>
          </form>
          <form action={deleteMarketer}>
            <input type="hidden" name="id" value={m.id} />
            <ConfirmButton
              message={`هل أنت متأكد من حذف حساب المسوق الميداني «${m.name}»؟`}
              className="min-h-9 rounded-xl border border-[#f5c6cf] bg-[#fde8ec] px-3 text-xs font-bold text-[#c0334d]"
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
          <div className="flex flex-wrap gap-3 text-xs font-bold text-[var(--ck-text)]">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canViewAdmin" value="1" defaultChecked={canAdmin} className="size-4 accent-[#0b888f]" />
              <span>دخول كـ مدير</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" name="canViewStaff" value="1" defaultChecked={canStaff} className="size-4 accent-[#0b888f]" />
              <span>دخول كـ موظف</span>
            </label>
          </div>
          <div className="flex flex-col gap-2">
            <select
              name="accessMode"
              value={accessMode}
              onChange={(e) => setAccessMode(e.target.value === "SELECTED" ? "SELECTED" : "ALL")}
              className={field}
            >
              <option value="ALL">جميع المنشآت والحسابات المتاحة</option>
              <option value="SELECTED">منشآت محددة فقط</option>
            </select>
            {accessMode === "SELECTED" && (
              <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-[var(--ck-border)] bg-[var(--ck-emerald-50)]/40 p-2 sm:grid-cols-2">
                {branches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-xs font-semibold text-[var(--ck-text)]">
                    <input
                      type="checkbox"
                      name="branchIds"
                      value={b.id}
                      defaultChecked={assignedIds.includes(b.id)}
                      className="size-4 accent-[#0b888f]"
                    />
                    <span className="truncate">{b.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          {updateState?.error && (
            <p className="rounded-xl bg-[#fdeaea] p-2.5 text-xs font-bold text-[#d64545]">{updateState.error}</p>
          )}
          {updateState?.ok && (
            <p className="rounded-xl bg-[#e8faf5] p-2.5 text-xs font-bold text-[#0b888f]">تم حفظ تعديلات المسوق ✓</p>
          )}
          <button disabled={updating} className="min-h-10 rounded-xl bg-[#0b888f] px-4 text-xs font-bold text-white disabled:opacity-60">
            {updating ? "جاري الحفظ..." : "حفظ التعديلات"}
          </button>
        </form>
      )}

      {resetting && (
        <form action={resetAction} className="flex flex-col gap-2 border-t border-[var(--ck-border)] pt-3">
          <input type="hidden" name="id" value={m.id} />
          <div className="flex flex-wrap gap-2">
            <input
              type="password"
              name="password"
              dir="ltr"
              minLength={8}
              required
              placeholder="كلمة المرور الجديدة (8 أحرف على الأقل)"
              className={`${field} min-w-0 flex-1 text-left`}
            />
            <button disabled={resettingPending} className="min-h-10 rounded-xl bg-[#0b888f] px-4 text-xs font-bold text-white disabled:opacity-60">
              {resettingPending ? "جاري التحديث..." : "تعيين كلمة المرور"}
            </button>
          </div>
          {resetState?.error && (
            <p className="rounded-xl bg-[#fdeaea] p-2.5 text-xs font-bold text-[#d64545]">{resetState.error}</p>
          )}
          {resetState?.ok && (
            <p className="rounded-xl bg-[#e8faf5] p-2.5 text-xs font-bold text-[#0b888f]">
              تم إعادة تعيين كلمة المرور وتسجيل خروج الجلسات السابقة ✓
            </p>
          )}
        </form>
      )}
    </div>
  );
}

export default function MarketersSection({
  marketers,
  branches,
}: {
  marketers: MarketerRow[];
  branches: BranchOption[];
}) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(createMarketer, undefined);
  const [accessMode, setAccessMode] = useState<"ALL" | "SELECTED">("ALL");

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="ck-card flex flex-col gap-3">
        <div>
          <h2 className="text-base font-black text-[var(--ck-text)]">إضافة مسوق ميداني جديد</h2>
          <p className="text-xs text-[var(--ck-text-muted)]">
            يتيح للمسوق الميداني الدخول الآمن لحسابات المنشآت المسموح بها والتبديل بين واجهة المدير أو الموظف.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input name="name" required placeholder="اسم المسوق الميداني" className={field} />
          <input name="username" dir="ltr" required placeholder="اسم المستخدم (إنجليزي)" className={`${field} text-left`} />
          <input name="password" type="password" dir="ltr" minLength={8} required placeholder="كلمة المرور (8 أحرف+)" className={`${field} text-left`} />
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-[var(--ck-text)]">
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="canViewAdmin" value="1" defaultChecked className="size-4 accent-[#0b888f]" />
            <span>السماح بواجهة المدير</span>
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="canViewStaff" value="1" defaultChecked className="size-4 accent-[#0b888f]" />
            <span>السماح بواجهة الموظف</span>
          </label>
        </div>

        <div className="flex flex-col gap-2">
          <select
            name="accessMode"
            value={accessMode}
            onChange={(e) => setAccessMode(e.target.value === "SELECTED" ? "SELECTED" : "ALL")}
            className={field}
          >
            <option value="ALL">صلاحية الدخول إلى جميع المنشآت</option>
            <option value="SELECTED">تحديد منشآت معينة فقط</option>
          </select>
          {accessMode === "SELECTED" && (
            <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-[var(--ck-border)] bg-[var(--ck-emerald-50)]/40 p-2.5 sm:grid-cols-2">
              {branches.length === 0 ? (
                <div className="text-xs text-[var(--ck-text-muted)]">لا توجد منشآت مسجلة بعد.</div>
              ) : (
                branches.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-xs font-semibold text-[var(--ck-text)]">
                    <input type="checkbox" name="branchIds" value={b.id} className="size-4 accent-[#0b888f]" />
                    <span className="truncate">{b.name}</span>
                  </label>
                ))
              )}
            </div>
          )}
        </div>

        {state?.error && (
          <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">{state.error}</p>
        )}
        {state?.ok && (
          <p role="status" className="rounded-xl bg-[#e8faf5] p-3 text-xs font-bold text-[#0b888f]">
            تم إنشاء حساب المسوق الميداني بنجاح ✓
          </p>
        )}

        <button disabled={pending} className="min-h-11 rounded-xl bg-[#0b888f] px-4 text-sm font-bold text-white disabled:opacity-60">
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
            <MarketerCard key={m.id} m={m} branches={branches} />
          ))}
        </div>
      )}
    </div>
  );
}
