"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";

const name = z.string().trim().min(1).max(30);
const back = (msg?: string) => redirect(msg ? `/tables/manage?e=${encodeURIComponent(msg)}` : "/tables/manage");
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

export async function createTable(fd: FormData): Promise<void> {
  const admin = await requirePermission("tables:manage");
  const n = name.safeParse(fd.get("name"));
  if (!n.success) return back("اكتب اسماً أو رقماً للطاولة");
  try {
    const t = await db.diningTable.create({ data: { branchId: admin.branchId, name: n.data } });
    await db.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "TABLE_CREATED", entity: "DiningTable", entityId: t.id, details: { name: n.data } } });
  } catch (e) {
    if (isUnique(e)) return back("اسم الطاولة موجود مسبقاً");
    throw e;
  }
  revalidatePath("/");
  revalidatePath("/tables");
  back();
}

export async function renameTable(fd: FormData): Promise<void> {
  const admin = await requirePermission("tables:manage");
  const n = name.safeParse(fd.get("name"));
  const id = String(fd.get("id") ?? "");
  if (!n.success) return back("اسم غير صالح");
  try {
    const r = await db.diningTable.updateMany({ where: { id, branchId: admin.branchId, deleted: false }, data: { name: n.data } });
    if (r.count) await db.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "TABLE_RENAMED", entity: "DiningTable", entityId: id, details: { name: n.data } } });
  } catch (e) {
    if (isUnique(e)) return back("اسم الطاولة موجود مسبقاً");
    throw e;
  }
  revalidatePath("/");
  revalidatePath("/tables");
  back();
}

export async function deleteTable(fd: FormData): Promise<void> {
  const admin = await requirePermission("tables:manage");
  const id = String(fd.get("id") ?? "");
  let blocked = false;
  await db.$transaction(async (tx) => {
    const table = await tx.diningTable.findFirst({ where: { id, branchId: admin.branchId, deleted: false } });
    if (!table) return;
    const open = await tx.orderItem.count({ where: { order: { tableId: id, status: "OPEN" } } });
    if (open > 0) { blocked = true; return; } // never delete a table with an unpaid order
    await tx.order.updateMany({ where: { tableId: id, status: "OPEN" }, data: { status: "CANCELLED" } });
    await tx.diningTable.update({ where: { id }, data: { deleted: true } }); // soft delete: invoices keep their history
    await tx.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "TABLE_DELETED", entity: "DiningTable", entityId: id } });
  });
  revalidatePath("/");
  revalidatePath("/tables");
  back(blocked ? "لا يمكن حذف طاولة عليها طلب غير مدفوع" : undefined);
}

/** Used by the waiter's floating button on the tables screen: same rules as createTable, but returns a result. */
export async function addTableQuick(fd: FormData): Promise<{ error?: string }> {
  const admin = await requirePermission("tables:add");
  const n = name.safeParse(fd.get("name"));
  if (!n.success) return { error: "اكتب اسماً أو رقماً للطاولة" };
  try {
    const t = await db.diningTable.create({ data: { branchId: admin.branchId, name: n.data } });
    await db.activityLog.create({ data: { branchId: admin.branchId, userId: admin.id, action: "TABLE_CREATED", entity: "DiningTable", entityId: t.id, details: { name: n.data } } });
  } catch (e) {
    if (isUnique(e)) return { error: "اسم الطاولة موجود مسبقاً" };
    throw e;
  }
  revalidatePath("/");
  revalidatePath("/tables");
  revalidatePath("/tables/manage");
  return {};
}
