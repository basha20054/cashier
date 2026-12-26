"use server";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { SUBSCRIPTION_PLANS } from "@/lib/subscription";

const createSchema = z.object({
  name: z.string().trim().min(2).max(60),
  shopName: z.string().trim().max(60).optional(),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/),
  password: z.string().min(8).max(200),
  businessType: z.enum(["RESTAURANT", "SHOP", "PRODUCE", "PHARMACY", "DEBT_BOOK", "CHARGING_POINT"]),
  currency: z.enum(["ILS", "EUR"]).default("ILS"),
  maxDevices: z.coerce.number().int().min(1).max(20).default(1),
});

export type UserFormState = { error?: string; ok?: boolean } | undefined;

export async function createUser(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const parsed = createSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    return { error: "تحقق من البيانات: الاسم، واسم دخول إنجليزي (3 أحرف فأكثر)، وكلمة مرور 8 أحرف فأكثر، ونوع الخدمة" };
  }
  const { name, shopName, username, password, businessType, currency, maxDevices } = parsed.data;
  const branchName = shopName?.trim() || name;

  try {
    const passwordHash = await hashPassword(password);
    await db.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: { name: branchName, currency, businessType },
      });
      const created = await tx.user.create({
        data: {
          branchId: branch.id,
          name,
          username,
          role: "ADMIN",
          passwordHash,
          maxDevices,
          grants: [],
        },
      });
      await tx.activityLog.create({
        data: {
          branchId: branch.id,
          userId: admin.id,
          action: "SUBSCRIBER_CREATED",
          entity: "User",
          entityId: created.id,
          details: { username, shopName: branchName, businessType },
        },
      });
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { error: "اسم الدخول مستخدم مسبقاً" };
    throw e;
  }

  revalidatePath("/admin/users");
  return { ok: true };
}

const updateSchema = z.object({
  id: z.string().uuid(),
  shopName: z.string().trim().min(2).max(60),
  businessType: z.enum(["RESTAURANT", "SHOP", "PRODUCE", "PHARMACY", "DEBT_BOOK", "CHARGING_POINT"]),
  currency: z.enum(["ILS", "EUR"]).default("ILS"),
  maxDevices: z.coerce.number().int().min(1).max(20).optional(),
});

export async function updateSubscriber(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const parsed = updateSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return;

  const { id, shopName, businessType, currency, maxDevices } = parsed.data;
  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true, branchId: true } });
  if (!target || target.role === "SUPER_ADMIN") return;

  await db.$transaction([
    db.branch.update({ where: { id: target.branchId }, data: { name: shopName, businessType, currency } }),
    ...(maxDevices !== undefined ? [db.user.update({ where: { id: target.id }, data: { maxDevices } })] : []),
    db.activityLog.create({
      data: {
        branchId: target.branchId,
        userId: admin.id,
        action: "SUBSCRIBER_UPDATED",
        entity: "User",
        entityId: target.id,
        details: { shopName, businessType, currency, maxDevices },
      },
    }),
  ]);
  revalidatePath("/admin/users");
}

export async function revokeUserSessions(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true, branchId: true, username: true } });
  if (!target || target.role === "SUPER_ADMIN") return;

  await db.$transaction([
    db.session.deleteMany({ where: { userId: target.id } }),
    db.activityLog.create({
      data: {
        branchId: target.branchId,
        userId: admin.id,
        action: "SUBSCRIBER_SESSIONS_REVOKED",
        entity: "User",
        entityId: target.id,
        details: { username: target.username },
      },
    }),
  ]);
  revalidatePath("/admin/users");
}

export async function setUserActive(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  const active = fd.get("active") === "1";
  if (!id || id === admin.id) return;

  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true, branchId: true } });
  if (!target || target.role === "SUPER_ADMIN") return;

  await db.$transaction([
    db.user.update({ where: { id }, data: { active } }),
    ...(!active ? [db.session.deleteMany({ where: { userId: id } })] : []),
    db.activityLog.create({
      data: {
        branchId: target.branchId,
        userId: admin.id,
        action: active ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        entity: "User",
        entityId: id,
      },
    }),
  ]);
  revalidatePath("/admin/users");
}

export async function deleteSubscriber(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  if (!id || id === admin.id) return;

  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true, branchId: true, username: true } });
  if (!target || target.role === "SUPER_ADMIN") return;

  await db.$transaction(async (tx) => {
    const [otherUsers, branchInvoices, userOrders, userInvoices] = await Promise.all([
      tx.user.count({ where: { branchId: target.branchId, id: { not: target.id } } }),
      tx.invoice.count({ where: { branchId: target.branchId } }),
      tx.order.count({ where: { waiterId: target.id } }),
      tx.invoice.count({ where: { OR: [{ createdById: target.id }, { voidedById: target.id }] } }),
    ]);

    await tx.session.deleteMany({ where: { userId: target.id } });

    if (otherUsers === 0 && branchInvoices === 0) {
      // Isolated branch with no immutable invoices: clean hard-delete of the branch and all its data.
      await tx.orderItem.deleteMany({ where: { order: { branchId: target.branchId } } });
      await tx.order.deleteMany({ where: { branchId: target.branchId } });
      await tx.inventoryMovement.deleteMany({ where: { branchId: target.branchId } });
      await tx.purchaseItem.deleteMany({ where: { purchase: { branchId: target.branchId } } });
      await tx.purchase.deleteMany({ where: { branchId: target.branchId } });
      await tx.expense.deleteMany({ where: { branchId: target.branchId } });
      await tx.product.deleteMany({ where: { branchId: target.branchId } });
      await tx.category.deleteMany({ where: { branchId: target.branchId } });
      await tx.diningTable.deleteMany({ where: { branchId: target.branchId } });
      await tx.supplier.deleteMany({ where: { branchId: target.branchId } });
      await tx.debtEntry.deleteMany({ where: { branchId: target.branchId } });
      await tx.debtor.deleteMany({ where: { branchId: target.branchId } });
      await tx.setting.deleteMany({ where: { branchId: target.branchId } });
      await tx.activityLog.deleteMany({ where: { branchId: target.branchId } });
      await tx.user.delete({ where: { id: target.id } });
      await tx.branch.delete({ where: { id: target.branchId } });
      await tx.activityLog.create({
        data: {
          branchId: null,
          userId: admin.id,
          action: "SUBSCRIBER_DELETED",
          entity: "User",
          entityId: target.id,
          details: { username: target.username, hardDeleted: true },
        },
      });
    } else if (otherUsers > 0 && userOrders === 0 && userInvoices === 0) {
      await tx.activityLog.updateMany({ where: { userId: target.id }, data: { userId: null } });
      await tx.user.delete({ where: { id: target.id } });
      await tx.activityLog.create({
        data: {
          branchId: target.branchId,
          userId: admin.id,
          action: "SUBSCRIBER_DELETED",
          entity: "User",
          entityId: target.id,
          details: { username: target.username, hardDeleted: true },
        },
      });
    } else {
      // Branch has immutable invoices or linked records: soft-delete user and free their username.
      await tx.user.update({
        where: { id: target.id },
        data: { active: false, deleted: true, username: `deleted_${target.id}` },
      });
      await tx.activityLog.create({
        data: {
          branchId: target.branchId,
          userId: admin.id,
          action: "SUBSCRIBER_DELETED",
          entity: "User",
          entityId: target.id,
          details: { username: target.username, hardDeleted: false },
        },
      });
    }
  });

  revalidatePath("/admin/users");
}

export async function generateActivationCode(fd: FormData) {
  await requirePermission("users:manage");
  const plan = fd.get("plan") === "PRO" ? "PRO" : "BASIC";
  const cycle = fd.get("cycle") === "YEARLY" ? "YEARLY" : "MONTHLY";
  const durationDays = cycle === "YEARLY" ? 365 : 30;
  const maxDevices = SUBSCRIPTION_PLANS[plan].maxDevices;
  const part1 = crypto.randomBytes(2).toString("hex").toUpperCase();
  const part2 = crypto.randomBytes(2).toString("hex").toUpperCase();
  const code = `CASH-${part1}-${part2}`;

  await db.activationCode.create({
    data: { code, plan, durationDays, maxDevices },
  });
  revalidatePath("/admin/users");
}

export async function approvePaymentRequest(fd: FormData) {
  await requirePermission("users:manage");
  const id = String(fd.get("id") || "");
  if (!id) return;

  const now = new Date();
  await db.$transaction(async (tx) => {
    const reqRow = await tx.subscriptionPaymentRequest.findUnique({ where: { id } });
    if (!reqRow || reqRow.status !== "PENDING") return;

    await tx.subscriptionPaymentRequest.update({
      where: { id: reqRow.id },
      data: { status: "APPROVED", reviewedAt: now },
    });

    if (reqRow.branchId) {
      const branch = await tx.branch.findUnique({
        where: { id: reqRow.branchId },
        select: { subscriptionEndDate: true, trialExpiresAt: true },
      });
      const days = reqRow.billingCycle === "YEARLY" ? 365 : 30;
      const baseMs = Math.max(now.getTime(), (branch?.subscriptionEndDate ?? branch?.trialExpiresAt ?? now).getTime());
      const newEnd = new Date(baseMs + days * 86_400_000);
      const planKey = reqRow.plan === "PRO" ? "PRO" : "BASIC";

      await tx.branch.update({
        where: { id: reqRow.branchId },
        data: {
          isTrial: false,
          subscriptionPlan: planKey,
          subscriptionEndDate: newEnd,
          isActive: true,
        },
      });
      await tx.user.updateMany({
        where: { branchId: reqRow.branchId, deleted: false },
        data: { maxDevices: SUBSCRIPTION_PLANS[planKey].maxDevices, active: true },
      });
    }
  });

  revalidatePath("/admin/users");
}

export async function rejectPaymentRequest(fd: FormData) {
  await requirePermission("users:manage");
  const id = String(fd.get("id") || "");
  if (!id) return;
  await db.subscriptionPaymentRequest.update({
    where: { id },
    data: { status: "REJECTED", reviewedAt: new Date() },
  });
  revalidatePath("/admin/users");
}

export async function extendBranchSubscription(fd: FormData) {
  await requirePermission("users:manage");
  const branchId = String(fd.get("branchId") || "");
  const days = Math.max(1, Math.min(3650, Number(fd.get("days") || 30)));
  const plan = fd.get("plan") === "PRO" ? "PRO" : "BASIC";
  if (!branchId) return;

  const now = new Date();
  const branch = await txOrDbBranch(branchId);
  const baseMs = Math.max(now.getTime(), (branch?.subscriptionEndDate ?? now).getTime());
  const newEnd = new Date(baseMs + days * 86_400_000);

  await db.branch.update({
    where: { id: branchId },
    data: { isTrial: false, subscriptionPlan: plan, subscriptionEndDate: newEnd, isActive: true },
  });
  await db.user.updateMany({
    where: { branchId, deleted: false },
    data: { maxDevices: SUBSCRIPTION_PLANS[plan].maxDevices, active: true },
  });
  revalidatePath("/admin/users");
}

async function txOrDbBranch(branchId: string) {
  return db.branch.findUnique({ where: { id: branchId }, select: { subscriptionEndDate: true } });
}
