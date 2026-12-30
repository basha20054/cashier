"use client";

import { useMemo, useState } from "react";
import { BUSINESS_OPTIONS, type BusinessType } from "@/lib/business";
import { switchMarketerBranch } from "./actions";

export type MarketerBranchCard = {
  id: string;
  name: string;
  businessType: BusinessType;
  currency: string;
  isTrial: boolean;
  isActive: boolean;
  ownerName: string;
  invoiceCount: number;
};

export default function MarketerPortalClient({
  branches,
  canAdmin,
  canStaff,
  error,
}: {
  branches: MarketerBranchCard[];
  canAdmin: boolean;
  canStaff: boolean;
  error?: string;
}) {
  const [query, setQuery] = useState("");
  const [bizFilter, setBizFilter] = useState<string>("ALL");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return branches.filter((b) => {
      if (bizFilter !== "ALL" && b.businessType !== bizFilter) return false;
      if (!q) return true;
      return b.name.toLowerCase().includes(q) || b.ownerName.toLowerCase().includes(q);
    });
  }, [branches, query, bizFilter]);

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-xs font-bold text-[#d64545]">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[var(--ck-text-muted)]">الحسابات المتاحة</div>
          <b className="ck-num text-xl text-[#0b888f]">{branches.length}</b>
        </div>
        <div className="ck-card text-center">
          <div className="text-[11px] font-bold text-[var(--ck-text-muted)]">الواجهات المسموحة</div>
          <b className="text-sm font-black text-[#1c8a5f]">
            {canAdmin && canStaff ? "مدير وموظف" : canAdmin ? "مدير فقط" : canStaff ? "موظف فقط" : "لا يوجد"}
          </b>
        </div>
        <div className="ck-card col-span-2 text-center sm:col-span-1">
          <div className="text-[11px] font-bold text-[var(--ck-text-muted)]">إجمالي الفواتير</div>
          <b className="ck-num text-xl text-[var(--ck-text)]">
            {branches.reduce((s, b) => s + b.invoiceCount, 0)}
          </b>
        </div>
      </div>

      <div className="ck-card flex flex-wrap gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث باسم المنشأة أو صاحب الحساب..."
          className="ck-input min-w-0 flex-1"
        />
        <select
          value={bizFilter}
          onChange={(e) => setBizFilter(e.target.value)}
          aria-label="تصفية حسب نوع النشاط"
          className="ck-input w-auto"
        >
          <option value="ALL">كل الأنشطة</option>
          {BUSINESS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.shortLabel}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="ck-card text-center text-sm font-bold text-[var(--ck-text-muted)]">
          لا توجد حسابات منشآت متاحة مطابقة للبحث حالياً.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((b) => {
            const biz = BUSINESS_OPTIONS.find((x) => x.value === b.businessType);
            const allowStaff = canStaff && b.businessType !== "DEBT_BOOK";
            return (
              <div key={b.id} className="ck-card flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <b className="truncate text-sm text-[var(--ck-text)]">{b.name}</b>
                      <span className="ck-badge ck-badge--info">{biz?.shortLabel ?? b.businessType}</span>
                      {b.isTrial && <span className="ck-badge ck-badge--awaiting">تجريبي</span>}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--ck-text-muted)]">
                      {b.ownerName} · {b.invoiceCount} فاتورة · {b.currency === "EUR" ? "€ يورو" : "₪ شيكل"}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {canAdmin && (
                    <form action={switchMarketerBranch} className="flex-1 min-w-[120px]">
                      <input type="hidden" name="branchId" value={b.id} />
                      <input type="hidden" name="viewRole" value="ADMIN" />
                      <button className="min-h-10 w-full rounded-xl bg-[#0b888f] px-3 text-xs font-bold text-white">
                        دخول كـ مدير
                      </button>
                    </form>
                  )}
                  {allowStaff && (
                    <form action={switchMarketerBranch} className="flex-1 min-w-[120px]">
                      <input type="hidden" name="branchId" value={b.id} />
                      <input type="hidden" name="viewRole" value="WAITER" />
                      <button className="min-h-10 w-full rounded-xl border border-[#0b888f] bg-[#e8faf5] px-3 text-xs font-bold text-[#0b888f]">
                        دخول كـ موظف
                      </button>
                    </form>
                  )}
                  {!canAdmin && !allowStaff && (
                    <div className="text-xs font-bold text-[var(--ck-text-muted)]">
                      لا توجد واجهة مفعّلة لهذا النوع من الحسابات
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
