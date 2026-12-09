"use client";
import { useState, useTransition } from "react";
import { addTableQuick } from "@/app/tables/manage/actions";

export default function AddTableFab() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = (fd: FormData) =>
    startTransition(async () => {
      const r = await addTableQuick(fd);
      if (r.error) setError(r.error);
      else { setError(""); setOpen(false); }
    });

  return (
    <div className="flex w-fit flex-col gap-2 self-start">
      <button
        type="button"
        onClick={() => { setOpen((o) => !o); setError(""); }}
        aria-expanded={open}
        className="flex min-h-11 items-center gap-2 rounded-full bg-[#4d56a7] px-4 text-sm font-bold text-white shadow-md"
      >
        <span aria-hidden="true" className="text-xl leading-none">{open ? "×" : "+"}</span>
        {open ? "إغلاق" : "إضافة طاولة"}
      </button>
      {open && (
        <form action={submit} className="ck-card flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 shadow-xl">
          <input name="name" autoFocus required maxLength={30} placeholder="اسم أو رقم الطاولة" className="min-h-11 rounded-xl border border-[#e3e6f2] px-3 text-sm" />
          {error && <p role="alert" className="text-xs font-bold text-[#d64545]">{error}</p>}
          <button disabled={pending} className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-bold text-white disabled:opacity-60">
            {pending ? "جارٍ الحفظ..." : "إضافة"}
          </button>
        </form>
      )}
    </div>
  );
}
