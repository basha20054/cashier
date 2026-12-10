"use client";
import { useState } from "react";

function resizeImageToDataUrl(file: File, maxSize = 140): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("invalid image"));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("no canvas"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function ImagePicker({ initialUrl }: { initialUrl?: string | null }) {
  const [url, setUrl] = useState(initialUrl ?? "");

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setUrl(dataUrl);
    } catch {
      // Ignore invalid file
    }
  };

  return (
    <div className="flex items-center gap-2.5">
      <input type="hidden" name="imageUrl" value={url} />
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-11 shrink-0 rounded-xl border border-[#e3e6f2] object-cover" />
      ) : (
        <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-dashed border-[#e3e6f2] bg-[#f5f6fb] text-[10px] text-[#646b8c]">
          صورة
        </div>
      )}
      <label className="flex min-h-10 cursor-pointer items-center rounded-xl border border-[#e3e6f2] bg-[#f5f6fb] px-3 text-xs font-bold text-[#1b1f3b] hover:border-[#4d56a7]">
        {url ? "تغيير الصورة" : "إضافة صورة مصغرة"}
        <input type="file" accept="image/*" onChange={onFile} className="sr-only" />
      </label>
      {url && (
        <button
          type="button"
          onClick={() => setUrl("")}
          className="min-h-10 rounded-xl border border-[#f5c6cf] bg-[#fde8ec] px-2.5 text-xs font-bold text-[#c0334d]"
        >
          حذف
        </button>
      )}
    </div>
  );
}
