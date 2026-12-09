"use client";
export default function PrintButton() {
  return (
    <button onClick={() => window.print()} className="min-h-12 flex-1 rounded-xl bg-[#4d56a7] px-3 font-bold text-white print:hidden">
      طباعة
    </button>
  );
}
