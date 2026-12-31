"use client";
import { useActionState } from "react";
import { addMember, updateMember, type UserFormState } from "./actions";


function RoleSelect({ defaultValue, canBeSeller }: { defaultValue: "ADMIN" | "WAITER"; canBeSeller: boolean }) {
  return (
    <select name="role" defaultValue={defaultValue} aria-label="صلاحية الحساب" className="ck-adm-field ck-adm-grow">
      <option value="ADMIN">مدير وبيّاع</option>
      <option value="WAITER" disabled={!canBeSeller}>بيّاع فقط</option>
    </select>
  );
}

function Message({ state, ok }: { state: UserFormState; ok: string }) {
  if (state?.error) return <p role="alert" className="ck-adm-note ck-adm-note--error ck-adm-full w-full">{state.error}</p>;
  if (state?.ok) return <p role="status" className="ck-adm-note ck-adm-note--ok ck-adm-full w-full">{ok}</p>;
  return null;
}

/** Role and device limit of one sign-in */
export function MemberRoleForm({
  id,
  role,
  maxDevices,
  canBeSeller,
}: {
  id: string;
  role: "ADMIN" | "WAITER";
  maxDevices: number;
  canBeSeller: boolean;
}) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(updateMember, undefined);
  return (
    // The key puts the saved values back in the fields after each save
    <form key={`${role}-${maxDevices}`} action={action} className="ck-adm-row">
      <input type="hidden" name="id" value={id} />
      <RoleSelect defaultValue={role} canBeSeller={canBeSeller} />
      <label className="ck-adm-devices">
        أجهزة
        <input name="maxDevices" type="number" min={1} max={20} defaultValue={maxDevices} dir="ltr" aria-label="عدد الأجهزة" className="ck-adm-field ck-adm-field--num" />
      </label>
      <button disabled={pending} className="ck-adm-btn ck-adm-btn--primary ck-adm-half">حفظ</button>
      <Message state={state} ok="انحفظ" />
    </form>
  );
}

/** Adds another sign-in to the shop */
export function AddMemberForm({ branchId, canBeSeller }: { branchId: string; canBeSeller: boolean }) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(addMember, undefined);
  return (
    <details className="rounded-xl border border-dashed border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2" open={state?.error ? true : undefined}>
      <summary className="cursor-pointer py-1 text-xs font-black text-[var(--ck-emerald-700)]">+ إضافة حساب لنفس المحل</summary>
      <form action={action} className="ck-adm-row mt-2">
        <input type="hidden" name="branchId" value={branchId} />
        <input name="name" placeholder="الاسم" aria-label="الاسم" required className="ck-adm-field ck-adm-grow" />
        <RoleSelect defaultValue={canBeSeller ? "WAITER" : "ADMIN"} canBeSeller={canBeSeller} />
        <input name="username" placeholder="اسم الدخول (إنجليزي)" aria-label="اسم الدخول" required dir="ltr" autoComplete="off" className="ck-adm-field ck-adm-grow text-left" />
        <input name="password" type="password" placeholder="كلمة المرور (8+ أحرف)" aria-label="كلمة المرور" required dir="ltr" autoComplete="new-password" className="ck-adm-field ck-adm-grow text-left" />
        <label className="ck-adm-devices">
          أجهزة
          <input name="maxDevices" type="number" min={1} max={20} defaultValue={1} dir="ltr" aria-label="عدد الأجهزة" className="ck-adm-field ck-adm-field--num" />
        </label>
        <button disabled={pending} className="ck-adm-btn ck-adm-btn--primary ck-adm-half">إضافة</button>
        <Message state={state} ok="انضاف الحساب" />
      </form>
    </details>
  );
}
