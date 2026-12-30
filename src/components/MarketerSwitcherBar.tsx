import { exitMarketerBranch, resetMarketerDemo, switchMarketerRole } from "@/app/marketer/actions";

export default function MarketerSwitcherBar({
  branchName,
  currentRole,
  canAdmin,
  canStaff,
}: {
  branchName: string;
  currentRole: "ADMIN" | "WAITER";
  canAdmin: boolean;
  canStaff: boolean;
}) {
  return (
    <div
      className="print:hidden border-b border-[var(--glass-line)] bg-[var(--glass)] px-3 py-2 text-xs"
      style={{ WebkitBackdropFilter: "blur(16px)", backdropFilter: "blur(16px)" }}
    >
      <div className="ck-container flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="ck-badge ck-badge--awaiting">حساب عرض وهمي</span>
          <b className="truncate text-[var(--ck-text)]">{branchName}</b>
          <span className="text-[var(--ck-text-muted)]">
            ({currentRole === "ADMIN" ? "واجهة المدير" : "واجهة الموظف"})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {canAdmin && canStaff && (
            <form action={switchMarketerRole}>
              <input type="hidden" name="viewRole" value={currentRole === "ADMIN" ? "WAITER" : "ADMIN"} />
              <button className="min-h-8 rounded-lg border border-[var(--ck-border)] bg-[var(--ck-emerald-50)] px-2.5 text-[11px] font-bold text-[var(--ck-accent)]">
                {currentRole === "ADMIN" ? "واجهة الموظف" : "واجهة المدير"}
              </button>
            </form>
          )}
          <form action={resetMarketerDemo}>
            <button className="min-h-8 rounded-lg border border-[#ffc7ad] bg-[#fff0ea] px-2.5 text-[11px] font-bold text-[#c95224]">
              تصفير البيانات
            </button>
          </form>
          <form action={exitMarketerBranch}>
            <button className="min-h-8 rounded-lg bg-[#0b888f] px-3 text-[11px] font-bold text-white">
              تبديل الواجهة
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
