"use client";
import { useState } from "react";
import BarcodeScanButton from "./BarcodeScanButton";

export default function BarcodeInput({
  defaultValue = "",
  placeholder = "الباركود (اختياري)",
}: {
  defaultValue?: string | null;
  placeholder?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  return (
    <div className="flex gap-2">
      <input
        name="barcode"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        dir="ltr"
        maxLength={40}
        placeholder={placeholder}
        className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#e3e6f2] bg-white px-3 text-left text-sm"
      />
      <BarcodeScanButton label="مسح" onDetected={(code) => setValue(code)} />
    </div>
  );
}
