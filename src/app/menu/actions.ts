"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requireAnyPermission, requirePermission } from "@/lib/auth";
import { userCan } from "@/lib/permissions";
import { parseMoneyToCents } from "@/lib/money";

const back = (msg?: string) => redirect(msg ? `/menu?e=${encodeURIComponent(msg)}` : "/menu");
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const text = z.string().trim().min(1).max(60);
const unitText = z.string().trim().min(1).max(20);

function parseImageUrl(raw: FormDataEntryValue | null): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (s.length > 45_000) return null;
  if (s.startsWith("data:image/") || s.startsWith("https://") || s.startsWith("http://")) return s;
  return null;
}

function parseExpiryDate(raw: FormDataEntryValue | null): Date | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseStripsPerBox(raw: FormDataEntryValue | null): number {
  const n = Math.trunc(Number(raw ?? "1"));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(100, n);
}

export async function createCategory(fd: FormData): Promise<void> {
  const admin = await requirePermission("menu:manage");
  const n = text.safeParse(fd.get("name"));
  if (!n.success) return back("اكتب اسم التصنيف");
  try {
    await db.category.create({ data: { branchId: admin.branchId, name: n.data } });
  } catch (e) {
    if (isUnique(e)) return back("التصنيف موجود مسبقاً");
    throw e;
  }
  revalidatePath("/menu");
  back();
}

export async function createProduct(fd: FormData): Promise<void> {
  const admin = await requirePermission("menu:manage");
  const n = text.safeParse(fd.get("name"));
  const u = unitText.safeParse(fd.get("unit") || "قطعة");
  const imageUrl = parseImageUrl(fd.get("imageUrl"));
  const barcode = String(fd.get("barcode") ?? "").trim().slice(0, 40) || null;
  const activeIngredient = String(fd.get("activeIngredient") ?? "").trim().slice(0, 80) || null;
  const stripsPerBox = parseStripsPerBox(fd.get("stripsPerBox"));
  const stripPriceRaw = String(fd.get("stripPrice") ?? "").trim();
  const stripPriceCents = stripPriceRaw ? parseMoneyToCents(stripPriceRaw) : null;
  const expiryDate = parseExpiryDate(fd.get("expiryDate"));
  const price = parseMoneyToCents(String(fd.get("price") ?? ""));
  const cost = parseMoneyToCents(String(fd.get("cost") || "0"));
  const categoryId = String(fd.get("categoryId") ?? "");
  if (!n.success || !u.success || price === null || cost === null) return back("تحقق من الاسم والسعر والتكلفة (أرقام بحد أقصى خانتين عشريتين)");
  if (stripPriceRaw && stripPriceCents === null) return back("تحقق من سعر الشريط");
  const cat = await db.category.findFirst({ where: { id: categoryId, branchId: admin.branchId, deleted: false } });
  if (!cat) return back("اختر تصنيفاً");
  const p = await db.product.create({
    data: {
      branchId: admin.branchId,
      categoryId,
      name: n.data,
      unit: u.data,
      barcode,
      activeIngredient,
      stripsPerBox,
      stripPriceCents,
      expiryDate,
      imageUrl,
      priceCents: price,
      costCents: cost,
    },
  });
  await db.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "PRODUCT_CREATED", entity: "Product", entityId: p.id, details: { name: n.data, unit: u.data, priceCents: price } } });
  revalidatePath("/menu");
  revalidatePath("/sell");
  back();
}

export async function updateProduct(fd: FormData): Promise<void> {
  // Admins, and users an admin granted "menu:edit". Only admins may change cost, category and stock.
  const user = await requireAnyPermission(["menu:manage", "menu:edit"]);
  const canManage = userCan(user, "menu:manage");
  const id = String(fd.get("id") ?? "");
  const n = text.safeParse(fd.get("name"));
  const u = canManage ? unitText.safeParse(fd.get("unit") || "قطعة") : { success: true as const, data: "قطعة" };
  const price = parseMoneyToCents(String(fd.get("price") ?? ""));
  const cost = canManage ? parseMoneyToCents(String(fd.get("cost") || "0")) : 0;
  if (!n.success || !u.success || price === null || cost === null) return back("تحقق من الاسم والسعر والتكلفة");
  const available = fd.get("available") === "on";
  const imageUrl = parseImageUrl(fd.get("imageUrl"));
  const barcode = canManage ? (String(fd.get("barcode") ?? "").trim().slice(0, 40) || null) : undefined;
  const activeIngredient = canManage ? (String(fd.get("activeIngredient") ?? "").trim().slice(0, 80) || null) : undefined;
  const stripsPerBox = canManage && fd.has("stripsPerBox") ? parseStripsPerBox(fd.get("stripsPerBox")) : undefined;
  const stripPriceRaw = canManage && fd.has("stripPrice") ? String(fd.get("stripPrice") ?? "").trim() : null;
  const stripPriceCents = stripPriceRaw !== null ? (stripPriceRaw ? parseMoneyToCents(stripPriceRaw) : null) : undefined;
  if (stripPriceRaw && stripPriceCents === null) return back("تحقق من سعر الشريط");
  const expiryDate = canManage && fd.has("expiryDate") ? parseExpiryDate(fd.get("expiryDate")) : undefined;
  let categoryId: string | undefined;
  let tracksStock = false;
  let stockQty = 0;
  if (canManage) {
    const wanted = String(fd.get("categoryId") ?? "");
    const cat = wanted ? await db.category.findFirst({ where: { id: wanted, branchId: user.branchId, deleted: false } }) : null;
    if (!cat) return back("اختر تصنيفاً صحيحاً");
    categoryId = cat.id;
    tracksStock = fd.get("tracksStock") === "on";
    if (tracksStock) {
      const raw = String(fd.get("stockQty") ?? "").trim().replace(",", ".");
      if (!/^\d{1,7}(\.\d{1,3})?$/.test(raw)) return back("أدخل الكمية المتوفرة كرقم (3 خانات عشرية كحد أقصى)");
      stockQty = Number(raw);
    }
  }
  const missing = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${id} FOR UPDATE`;
    const before = await tx.product.findFirst({ where: { id, branchId: user.branchId, deleted: false } });
    if (!before) return true;
    await tx.product.update({
      where: { id },
      data: {
        name: n.data,
        imageUrl,
        priceCents: price,
        available,
        ...(canManage
          ? {
              unit: u.data,
              costCents: cost,
              categoryId,
              tracksStock,
              ...(barcode !== undefined ? { barcode } : {}),
              ...(activeIngredient !== undefined ? { activeIngredient } : {}),
              ...(stripsPerBox !== undefined ? { stripsPerBox } : {}),
              ...(stripPriceCents !== undefined ? { stripPriceCents } : {}),
              ...(expiryDate !== undefined ? { expiryDate } : {}),
              ...(tracksStock ? { stockQty } : {}),
            }
          : {}),
      },
    });
    // A manual stock change is recorded as an ADJUSTMENT movement, so stock stays auditable.
    const delta = stockQty - Number(before.stockQty);
    if (canManage && tracksStock && Math.abs(delta) > 1e-9) {
      await tx.inventoryMovement.create({ data: { branchId: user.branchId, productId: id, type: "ADJUSTMENT", qty: delta, unitCostCents: cost, refId: null } });
    }
    await tx.activityLog.create({
      data: {
        branchId: user.branchId, userId: user.id, action: "PRODUCT_UPDATED", entity: "Product", entityId: id,
        details: { from: { name: before.name, priceCents: before.priceCents, available: before.available, stock: Number(before.stockQty) }, to: { name: n.data, priceCents: price, available, ...(canManage && tracksStock ? { stock: stockQty } : {}) } },
      },
    });
    return false;
  });
  if (missing) return back("الصنف غير موجود");
  revalidatePath("/menu");
  revalidatePath("/sell");
  revalidatePath("/purchases");
  revalidatePath("/tables/[id]", "page");
  back();
}

export async function deleteProduct(fd: FormData): Promise<void> {
  const admin = await requirePermission("menu:manage");
  const id = String(fd.get("id") ?? "");
  // Soft delete: old invoices keep the product name and price they were sold at.
  const r = await db.product.updateMany({ where: { id, branchId: admin.branchId }, data: { deleted: true, available: false } });
  if (r.count) await db.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "PRODUCT_DELETED", entity: "Product", entityId: id } });
  revalidatePath("/menu");
  revalidatePath("/tables/[id]", "page");
  back();
}

export async function renameCategory(fd: FormData): Promise<void> {
  const admin = await requirePermission("menu:manage");
  const id = String(fd.get("id") ?? "");
  const n = text.safeParse(fd.get("name"));
  if (!n.success) return back("اكتب اسم التصنيف");
  try {
    const before = await db.category.findFirst({ where: { id, branchId: admin.branchId, deleted: false } });
    if (!before) return back("التصنيف غير موجود");
    await db.category.update({ where: { id }, data: { name: n.data } });
    await db.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "CATEGORY_RENAMED", entity: "Category", entityId: id, details: { from: before.name, to: n.data } } });
  } catch (e) {
    if (isUnique(e)) return back("يوجد تصنيف بهذا الاسم");
    throw e;
  }
  revalidatePath("/menu");
  revalidatePath("/tables/[id]", "page");
  back();
}

export async function deleteCategory(fd: FormData): Promise<void> {
  const admin = await requirePermission("menu:manage");
  const id = String(fd.get("id") ?? "");
  let blocked = false;
  await db.$transaction(async (tx) => {
    const cat = await tx.category.findFirst({ where: { id, branchId: admin.branchId, deleted: false } });
    if (!cat) return;
    const live = await tx.product.count({ where: { categoryId: id, deleted: false } });
    if (live > 0) { blocked = true; return; } // never orphan products: move or delete them first
    await tx.category.update({ where: { id }, data: { deleted: true } }); // soft delete keeps history intact
    await tx.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "CATEGORY_DELETED", entity: "Category", entityId: id, details: { name: cat.name } } });
  });
  revalidatePath("/menu");
  revalidatePath("/tables/[id]", "page");
  back(blocked ? "لا يمكن حذف تصنيف فيه أصناف. انقل الأصناف لتصنيف آخر أو احذفها أولاً" : undefined);
}
