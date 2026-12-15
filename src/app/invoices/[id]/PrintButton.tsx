"use client";
export default function PrintButton() {
  return (
    <button onClick={() => window.print()} className="min-h-12 flex-1 rounded-xl bg-[#0b888f] px-3 font-bold text-white print:hidden">
      طباعة
    </button>
  );
}
