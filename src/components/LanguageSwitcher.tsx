import { LANG_OPTIONS, type Lang } from "@/lib/i18n";
import { setLanguage } from "@/app/actions/lang";

export default function LanguageSwitcher({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {LANG_OPTIONS.map((opt) => {
        const active = opt.value === lang;
        return (
          <form key={opt.value} action={setLanguage}>
            <input type="hidden" name="lang" value={opt.value} />
            <button
              type="submit"
              className={`rounded-xl border font-bold transition ${
                compact ? "px-2.5 py-1 text-[11px]" : "min-h-10 px-3.5 text-xs"
              } ${
                active
                  ? "border-[#4d56a7] bg-[#4d56a7] text-white"
                  : "border-[#e3e6f2] bg-white text-[#1b1f3b] hover:border-[#666dbf]"
              }`}
            >
              {compact ? opt.short : opt.label}
            </button>
          </form>
        );
      })}
    </div>
  );
}
