"use client";
import { useMemo, useRef, useState } from "react";
import { creditLeft, debtStatement, whatsappNumber, type DebtMovement } from "../lib/debtor";
import { centsToInput, formatMoney, parseMoneyToCents } from "../lib/money";
import WhatsAppIcon from "./WhatsAppIcon";

/** Debtor page tools: send the statement on WhatsApp, and keep the phone and debt limit (website and mobile app) */
export default function DebtorPanel({
  name,
  phone,
  creditLimitCents,
  balanceCents,
  currency,
  shopName,
  movements,
  onSave,
}: {
  name: string;
  phone: string | null | undefined;
  creditLimitCents: number | null | undefined;
  balanceCents: number;
  currency: string;
  shopName: string;
  movements: DebtMovement[];
  /** Returns an error to show, or null when saved */
  onSave: (details: { phone: string | null; creditLimitCents: number | null }) => Promise<string | null> | string | null;
}) {
  const phoneRef = useRef<HTMLInputElement>(null);
  const [phoneText, setPhoneText] = useState(phone ?? "");
  const [limitText, setLimitText] = useState(creditLimitCents == null ? "" : centsToInput(creditLimitCents));
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const statement = useMemo(
    () => debtStatement({ shopName, name, phone, balanceCents, currency, movements }),
    [shopName, name, phone, balanceCents, currency, movements],
  );
  const left = creditLeft(creditLimitCents, balanceCents);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneText.trim().slice(0, 30);
    const limit = limitText.trim() ? parseMoneyToCents(limitText) : null;
    if (cleanPhone && !whatsappNumber(cleanPhone)) return setNote({ ok: false, text: "رقم الجوال مش صحيح. مثال: 0591234567" });
    if (limitText.trim() && limit === null) return setNote({ ok: false, text: "سقف الدين لازم يكون رقم" });
    setSaving(true);
    try {
      const error = await onSave({ phone: cleanPhone || null, creditLimitCents: limit || null });
      setNote(error ? { ok: false, text: error } : { ok: true, text: "انحفظ ✓" });
    } catch {
      setNote({ ok: false, text: "ما انحفظ. تأكد من الإنترنت وجرّب مرة ثانية" });
    } finally {
      setSaving(false);
    }
  };

  const label = (
    <>
      <span className="ck-wa-badge" aria-hidden="true">
        <WhatsAppIcon size={20} />
      </span>
      <span className="ck-wa-send__text">
        <b>إرسال كشف الدين على واتساب</b>
        <small>{statement.url ? "كل السحوبات والدفعات والمبلغ المطلوب" : "أضف رقم الزبون أول"}</small>
      </span>
      <span aria-hidden="true">‹</span>
    </>
  );

  return (
    <>
      {statement.url ? (
        <a
          href={statement.url}
          target="_blank"
          rel="noopener noreferrer"
          className="ck-wa-send"
          onClick={() => {
            if (statement.older === 0) return;
            void navigator.clipboard?.writeText(statement.full).catch(() => {});
            setNote({ ok: true, text: `الكشف طويل، فجمعنا أقدم ${statement.older} حركة بسطر «رصيد سابق». الكشف الكامل انتسخ، الصقه بالمحادثة إذا بدك.` });
          }}
        >
          {label}
        </a>
      ) : (
        <button
          type="button"
          className="ck-wa-send ck-wa-send--off"
          onClick={() => {
            setNote({ ok: false, text: "اكتب رقم الزبون هون واكبس حفظ، وبعدها ابعت الكشف" });
            phoneRef.current?.focus();
          }}
        >
          {label}
        </button>
      )}

      <form onSubmit={save} className="ck-card ck-debtor-form">
        <label>
          <span>رقم الزبون (واتساب)</span>
          <input ref={phoneRef} type="tel" dir="ltr" maxLength={30} value={phoneText} onChange={(e) => setPhoneText(e.target.value)} placeholder="0591234567" className="ck-input" />
        </label>
        <label>
          <span>سقف الدين (اختياري)</span>
          <input inputMode="decimal" dir="ltr" value={limitText} onChange={(e) => setLimitText(e.target.value)} placeholder="بدون سقف" className="ck-input" />
        </label>
        <button type="submit" disabled={saving} className="ck-btn ck-btn--primary">{saving ? "جارٍ الحفظ..." : "حفظ"}</button>
        {left !== null && (
          <p className={`ck-debtor-form__left ${left === 0 ? "is-out" : ""}`}>
            المتبقي من السقف: <b className="ck-num">{formatMoney(left, currency)}</b>
          </p>
        )}
        {note && <p role={note.ok ? "status" : "alert"} className={`ck-debtor-form__note ${note.ok ? "is-ok" : ""}`}>{note.text}</p>}
      </form>
    </>
  );
}
