"use client";
import { useActionState } from "react";
import { addMember, updateMember, type UserFormState } from "./actions";

const field = "min-h-10 rounded-xl border border-[#d7ece7] bg-white px-3 text-xs";
const devices = "min-h-8 w-12 rounded-lg border border-[#d7ece7] bg-white px-1 text-center text-xs font-bold text-[#0b2a2e]";

function RoleSelect({ defaultValue, canBeSeller }: { defaultValue: "ADMIN" | "WAITER"; canBeSeller: boolean }) {
  return (
    <select name="role" defaultValue={defaultValue} aria-label="صلاحية الحساب" className={`${field} min-w-0 flex-1`}>
      <option value="ADMIN">مدير وبيّاع</option>
      <option value="WAITER" disabled={!canBeSeller}>بيّاع فقط</option>
    </select>
  );
}

function Message({ state, ok }: { state: UserFormState; ok: string }) {
  if (state?.error) return <p role="alert" className="w-full text-xs font-bold text-[#d64545]">{state.error}</p>;
  if (state?.ok) return <p role="status" className="w-full text-xs font-bold text-[#1c8a5f]">{ok}</p>;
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
    <form key={`${role}-${maxDevices}`} action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <RoleSelect defaultValue={role} canBeSeller={canBeSeller} />
      <label className="flex items-center gap-1 text-[11px] font-bold text-[#547276]">
        أجهزة:
        <input name="maxDevices" type="number" min={1} max={20} defaultValue={maxDevices} dir="ltr" className={devices} />
      </label>
      <button disabled={pending} className="min-h-10 rounded-xl bg-[#0b888f] px-3 text-xs font-bold text-white disabled:opacity-60">حفظ</button>
      <Message state={state} ok="انحفظ" />
    </form>
  );
}

/** Adds another sign-in to the shop */
export function AddMemberForm({ branchId, canBeSeller }: { branchId: string; canBeSeller: boolean }) {
  const [state, action, pending] = useActionState<UserFormState, FormData>(addMember, undefined);
  return (
    <details className="rounded-xl border border-[#d7ece7] px-3 py-2" open={state?.error ? true : undefined}>
      <summary className="cursor-pointer text-xs font-bold text-[#0b888f]">+ إضافة حساب لنفس المحل</summary>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="branchId" value={branchId} />
        <input name="name" placeholder="الاسم" aria-label="الاسم" required className={`${field} min-w-0 flex-1 basis-32`} />
        <RoleSelect defaultValue={canBeSeller ? "WAITER" : "ADMIN"} canBeSeller={canBeSeller} />
        <input name="username" placeholder="اسم الدخول (إنجليزي)" aria-label="اسم الدخول" required dir="ltr" autoComplete="off" className={`${field} min-w-0 flex-1 basis-40 text-left`} />
        <input name="password" type="password" placeholder="كلمة المرور (8+ أحرف)" aria-label="كلمة المرور" required dir="ltr" autoComplete="new-password" className={`${field} min-w-0 flex-1 basis-40 text-left`} />
        <label className="flex items-center gap-1 text-[11px] font-bold text-[#547276]">
          أجهزة:
          <input name="maxDevices" type="number" min={1} max={20} defaultValue={1} dir="ltr" className={devices} />
        </label>
        <button disabled={pending} className="min-h-10 rounded-xl bg-[#0b888f] px-3 text-xs font-bold text-white disabled:opacity-60">إضافة</button>
        <Message state={state} ok="انضاف الحساب" />
      </form>
    </details>
  );
}
