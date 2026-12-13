import { db } from "@/lib/db";
import { requireAnyPermission } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { centsToInput } from "@/lib/money";
import { getBusinessConfig, PRODUCT_UNITS } from "@/lib/business";
import AppShell from "@/components/AppShell";
import ConfirmButton from "./ConfirmButton";
import ImagePicker from "./ImagePicker";
import { createCategory, createProduct, deleteCategory, deleteProduct, renameCategory, updateProduct } from "./actions";

const field = "min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm";
const ghost = "min-h-11 rounded-xl border border-[#e3e6f2] bg-white px-3 text-sm font-bold";

const fmtDateInput = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function MenuPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const user = await requireAnyPermission(["menu:manage", "menu:edit"]);
  const canManage = userCan(user, "menu:manage");
  const biz = getBusinessConfig(user.businessType);
  const isPharmacy = user.businessType === "PHARMACY";
  const { e } = await searchParams;

  const categories = await db.category.findMany({
    where: { branchId: user.branchId, deleted: false },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { products: { where: { deleted: false }, orderBy: { name: "asc" } } },
  });

  return (
    <AppShell user={user} title={biz.itemsLabel}>
      {e && <p role="alert" className="rounded-xl bg-[#fdeaea] p-3 text-sm font-bold text-[#d64545]">{e}</p>}
      {!canManage && <p className="ck-card bg-[#eef0fa] text-sm">يمكنك تعديل اسم الصنف وسعره وتوفره.</p>}

      {canManage && (
        <form action={createCategory} className="ck-card flex gap-2">
          <input
            name="name"
            placeholder={
              isPharmacy
                ? "تصنيف جديد (مثال: مسكنات، مضادات حيوية، فيتامينات)"
                : biz.hasTables
                  ? "تصنيف جديد (مثال: مشروبات ساخنة)"
                  : "تصنيف جديد (مثال: خضار، فواكه، معلبات)"
            }
            required
            className={`${field} min-w-0 flex-1`}
          />
          <button className="min-h-11 rounded-xl bg-[#4d56a7] px-4 text-sm font-bold text-white">إضافة</button>
        </form>
      )}

      {canManage && categories.length > 0 && (
        <form action={createProduct} className="ck-card flex flex-col gap-2">
          <b className="text-sm">{isPharmacy ? "إضافة دواء / مستحضر جديد" : "صنف جديد"}</b>
          <div className="flex gap-2">
            <select name="categoryId" required className={`${field} min-w-0 flex-1`}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select name="unit" defaultValue={biz.defaultUnit} aria-label="الوحدة" className={`${field} w-28`}>
              {PRODUCT_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <input name="name" placeholder={isPharmacy ? "اسم الدواء التجاري (مثال: Panadol Extra)" : "اسم الصنف"} required className={field} />
          {isPharmacy && (
            <>
              <div className="flex gap-2">
                <input name="activeIngredient" placeholder="المادة الفعالة (اختياري)" className={`${field} min-w-0 flex-1`} />
                <input name="barcode" dir="ltr" placeholder="الباركود (اختياري)" className={`${field} min-w-0 flex-1 text-left`} />
              </div>
              <div className="flex gap-2">
                <input name="stripsPerBox" type="number" min={1} max={100} defaultValue={1} dir="ltr" placeholder="عدد الأشرطة بالعلبة" aria-label="عدد الأشرطة بالعلبة" className={`${field} min-w-0 flex-1 text-left`} />
                <input name="stripPrice" inputMode="decimal" dir="ltr" placeholder="سعر الشريط (اختياري)" aria-label="سعر الشريط" className={`${field} min-w-0 flex-1 text-left`} />
              </div>
              <label className="flex items-center justify-between gap-2 text-xs text-[#646b8c]">
                <span>تاريخ انتهاء الصلاحية (اختياري)</span>
                <input name="expiryDate" type="date" dir="ltr" className={`${field} w-44`} />
              </label>
            </>
          )}
          <div className="flex gap-2">
            <input name="price" inputMode="decimal" placeholder={isPharmacy ? "سعر العلبة" : "سعر البيع"} required dir="ltr" className={`${field} min-w-0 flex-1 text-left`} />
            <input name="cost" inputMode="decimal" placeholder="التكلفة" dir="ltr" className={`${field} min-w-0 flex-1 text-left`} />
          </div>
          <ImagePicker />
          <button className="min-h-11 rounded-xl bg-[#4d56a7] text-sm font-bold text-white">
            {isPharmacy ? "إضافة الدواء" : "إضافة الصنف"}
          </button>
        </form>
      )}

      {categories.map((c) => (
        <section key={c.id} className="flex flex-col gap-2">
          {canManage ? (
            <div className="flex gap-2">
              <form action={renameCategory} className="flex min-w-0 flex-1 gap-2">
                <input type="hidden" name="id" value={c.id} />
                <input name="name" defaultValue={c.name} required aria-label="اسم التصنيف" className={`${field} min-w-0 flex-1 font-bold text-[#1b1f3b]`} />
                <button className={ghost}>حفظ</button>
              </form>
              <form action={deleteCategory}>
                <input type="hidden" name="id" value={c.id} />
                <ConfirmButton message={`حذف التصنيف «${c.name}»؟`} className={`${ghost} text-[#d64545]`}>حذف</ConfirmButton>
              </form>
            </div>
          ) : (
            <h2 className="font-extrabold text-[#1b1f3b]">{c.name}</h2>
          )}
          {c.products.length === 0 && <p className="text-sm text-[#646b8c]">لا أصناف</p>}
          {c.products.map((p) => (
            <div key={p.id} className="ck-card flex flex-col gap-2">
              <form action={updateProduct} className="flex flex-col gap-2">
                <input type="hidden" name="id" value={p.id} />
                <input name="name" defaultValue={p.name} required className={field} />
                <ImagePicker initialUrl={p.imageUrl} />
                {canManage && (
                  <div className="flex gap-2">
                    <select name="categoryId" defaultValue={c.id} aria-label="التصنيف" className={`${field} min-w-0 flex-1`}>
                      {categories.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                    </select>
                    <select name="unit" defaultValue={p.unit} aria-label="الوحدة" className={`${field} w-28`}>
                      {PRODUCT_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                      {!PRODUCT_UNITS.includes(p.unit as (typeof PRODUCT_UNITS)[number]) && <option value={p.unit}>{p.unit}</option>}
                    </select>
                  </div>
                )}
                {canManage && isPharmacy && (
                  <>
                    <div className="flex gap-2">
                      <input name="activeIngredient" defaultValue={p.activeIngredient ?? ""} placeholder="المادة الفعالة" className={`${field} min-w-0 flex-1`} />
                      <input name="barcode" defaultValue={p.barcode ?? ""} dir="ltr" placeholder="الباركود" className={`${field} min-w-0 flex-1 text-left`} />
                    </div>
                    <div className="flex gap-2">
                      <label className="flex min-w-0 flex-1 flex-col text-[11px] text-[#646b8c]">
                        أشرطة/علبة
                        <input name="stripsPerBox" type="number" min={1} max={100} defaultValue={p.stripsPerBox} dir="ltr" className={`${field} text-left`} />
                      </label>
                      <label className="flex min-w-0 flex-1 flex-col text-[11px] text-[#646b8c]">
                        سعر الشريط
                        <input name="stripPrice" inputMode="decimal" defaultValue={p.stripPriceCents !== null ? centsToInput(p.stripPriceCents) : ""} dir="ltr" placeholder="تلقائي" className={`${field} text-left`} />
                      </label>
                      <label className="flex min-w-0 flex-1 flex-col text-[11px] text-[#646b8c]">
                        تاريخ الانتهاء
                        <input name="expiryDate" type="date" defaultValue={fmtDateInput(p.expiryDate)} dir="ltr" className={field} />
                      </label>
                    </div>
                  </>
                )}
                <div className="flex gap-2">
                  <input name="price" inputMode="decimal" defaultValue={centsToInput(p.priceCents)} dir="ltr" className={`${field} min-w-0 flex-1 text-left`} aria-label="سعر البيع" />
                  {canManage && <input name="cost" inputMode="decimal" defaultValue={centsToInput(p.costCents)} dir="ltr" className={`${field} min-w-0 flex-1 text-left`} aria-label="التكلفة" />}
                </div>
                {canManage && (
                  <div className="flex items-center gap-2 text-sm">
                    <label className="flex items-center gap-2 whitespace-nowrap"><input type="checkbox" name="tracksStock" defaultChecked={p.tracksStock} className="size-4 accent-[#4d56a7]" /> تتبّع المخزون</label>
                    <input name="stockQty" inputMode="decimal" defaultValue={p.stockQty.toString()} dir="ltr" aria-label="الكمية المتوفرة" placeholder="الكمية" className={`${field} min-w-0 flex-1 text-left`} />
                  </div>
                )}
                <div className="flex items-center justify-between text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" name="available" defaultChecked={p.available} className="size-4 accent-[#4d56a7]" /> متوفر</label>
                  <button className="min-h-10 rounded-xl border border-[#4d56a7] bg-[#eef0fa] px-4 font-bold text-[#4d56a7]">حفظ</button>
                </div>
              </form>
              {canManage && (
                <form action={deleteProduct}>
                  <input type="hidden" name="id" value={p.id} />
                  <ConfirmButton message={`حذف الصنف «${p.name}»؟`} className="min-h-10 w-full rounded-xl border border-[#f5c6cf] bg-[#fde8ec] text-sm font-bold text-[#c0334d]">حذف الصنف</ConfirmButton>
                </form>
              )}
            </div>
          ))}
        </section>
      ))}
    </AppShell>
  );
}
