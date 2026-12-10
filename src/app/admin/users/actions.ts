"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

const createSchema = z.object({
  name: z.string().trim().min(2).max(60),
  shopName: z.string().trim().max(60).optional(),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/),
  password: z.string().min(8).max(200),
  businessType: z.enum(["RESTAURANT", "SHOP", "PRODUCE"]),
  currency: z.enum(["ILS", "EUR"]).default("ILS"),
});

export type UserFormState = { error?: string; ok?: boolean } | undefined;

export async function createUser(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const parsed = createSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    return { error: "تحقق من البيانات: الاسم، واسم دخول إنجليزي (3 أحرف فأكثر)، وكلمة مرور 8 أحرف فأكثر، ونوع الخدمة" };
  }
  const { name, shopName, username, password, businessType, currency } = parsed.data;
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
  businessType: z.enum(["RESTAURANT", "SHOP", "PRODUCE"]),
  currency: z.enum(["ILS", "EUR"]).default("ILS"),
});

export async function updateSubscriber(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const parsed = updateSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return;

  const { id, shopName, businessType, currency } = parsed.data;
  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true, branchId: true } });
  if (!target || target.role === "SUPER_ADMIN") return;

  await db.$transaction([
    db.branch.update({ where: { id: target.branchId }, data: { name: shopName, businessType, currency } }),
    db.activityLog.create({
      data: {
        branchId: target.branchId,
        userId: admin.id,
        action: "SUBSCRIBER_UPDATED",
        entity: "User",
        entityId: target.id,
        details: { shopName, businessType, currency },
      },
    }),
  ]);
  revalidatePath("/admin/users");
}

const passwordSchema = z.object({
  id: z.string().uuid(),
  password: z.string().min(8).max(200),
});

export async function resetSubscriberPassword(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const parsed = passwordSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return;

  const { id, password } = parsed.data;
  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true, branchId: true } });
  if (!target || target.role === "SUPER_ADMIN") return;

  const passwordHash = await hashPassword(password);
  await db.$transaction([
    db.user.update({ where: { id }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId: id } }),
    db.activityLog.create({
      data: {
        branchId: target.branchId,
        userId: admin.id,
        action: "SUBSCRIBER_PASSWORD_RESET",
        entity: "User",
        entityId: id,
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
