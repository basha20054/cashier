"use server";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { SUBSCRIPTION_PLANS } from "@/lib/subscription";

const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/);
const devicesSchema = z.coerce.number().int().min(1).max(20).default(1);

/** A second sign-in for the same shop. ADMIN = manager who also sells, WAITER = seller only. */
const memberSchema = z.object({
  name: z.string().trim().min(2).max(60),
  username: usernameSchema,
  password: z.string().min(8).max(200),
  role: z.enum(["ADMIN", "WAITER"]),
  maxDevices: devicesSchema,
});
const MEMBER_ERROR = "تحقق من بيانات الحساب: الاسم، واسم دخول إنجليزي (3 أحرف فأكثر)، وكلمة مرور 8 أحرف فأكثر";
const LEDGER_ERROR = "دفتر الديون ما فيه بيّاع لحال، لأن كل شاشاته للمدير. اختر «مدير وبيّاع»";

const createSchema = z.object({
  name: z.string().trim().min(2).max(60),
  shopName: z.string().trim().max(60).optional(),
  username: usernameSchema,
  password: z.string().min(8).max(200),
  businessType: z.enum(["RESTAURANT", "SHOP", "PRODUCE", "PHARMACY", "DEBT_BOOK", "CHARGING_POINT"]),
  currency: z.enum(["ILS", "EUR"]).default("ILS"),
  maxDevices: devicesSchema,
  accountMode: z.enum(["ONE", "TWO"]).default("ONE"),
});

export type UserFormState = { error?: string; ok?: boolean } | undefined;

export async function createUser(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const parsed = createSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    return { error: "تحقق من البيانات: الاسم، واسم دخول إنجليزي (3 أحرف فأكثر)، وكلمة مرور 8 أحرف فأكثر، ونوع الخدمة" };
  }
  const { name, shopName, username, password, businessType, currency, maxDevices, accountMode } = parsed.data;
  const branchName = shopName?.trim() || name;

  let seller: z.infer<typeof memberSchema> | null = null;
  if (accountMode === "TWO") {
    if (businessType === "DEBT_BOOK") return { error: LEDGER_ERROR };
    const sellerParsed = memberSchema.safeParse({
      name: fd.get("sellerName"),
      username: fd.get("sellerUsername"),
      password: fd.get("sellerPassword"),
      role: "WAITER",
      maxDevices: fd.get("sellerMaxDevices") ?? 1,
    });
    if (!sellerParsed.success) return { error: `حساب البيّاع: ${MEMBER_ERROR}` };
    seller = sellerParsed.data;
    if (seller.username === username) return { error: "اسم دخول البيّاع لازم يكون غير اسم دخول المدير" };
  }

  try {
    const passwordHash = await hashPassword(password);
    const sellerHash = seller ? await hashPassword(seller.password) : null;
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
      if (seller && sellerHash) {
        const sellerUser = await tx.user.create({
          data: {
            branchId: branch.id,
            name: seller.name,
            username: seller.username,
            role: "WAITER",
            passwordHash: sellerHash,
            maxDevices: seller.maxDevices,
            grants: [],
          },
        });
        await tx.activityLog.create({
          data: {
            branchId: branch.id,
            userId: admin.id,
            action: "MEMBER_CREATED",
            entity: "User",
            entityId: sellerUser.id,
            details: { username: seller.username, role: "WAITER" },
          },
        });
      }
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { error: "اسم الدخول مستخدم مسبقاً" };
    throw e;
  }

  revalidatePath("/admin/users");
  return { ok: true };
}

/** Adds another sign-in to an existing shop. */
export async function addMember(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const branchId = String(fd.get("branchId") ?? "");
  const parsed = memberSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: MEMBER_ERROR };
  const { name, username, password, role, maxDevices } = parsed.data;

  const branch = await db.branch.findFirst({
    where: { id: branchId, users: { some: { role: { not: "SUPER_ADMIN" }, deleted: false } } },
    select: { id: true, businessType: true },
  });
  if (!branch) return { error: "المحل غير موجود" };
  if (role === "WAITER" && branch.businessType === "DEBT_BOOK") return { error: LEDGER_ERROR };

  try {
    const passwordHash = await hashPassword(password);
    await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { branchId: branch.id, name, username, role, passwordHash, maxDevices, grants: [] },
      });
      await tx.activityLog.create({
        data: {
          branchId: branch.id,
          userId: admin.id,
          action: "MEMBER_CREATED",
          entity: "User",
          entityId: created.id,
          details: { username, role },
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

/** Changes what one sign-in may do. A shop always keeps at least one manager. */
export async function updateMember(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const parsed = z
    .object({ id: z.string().min(1), role: z.enum(["ADMIN", "WAITER"]), maxDevices: devicesSchema })
    .safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: "بيانات غير صالحة" };
  const { id, role, maxDevices } = parsed.data;

  const error = await db.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id },
      select: { role: true, branchId: true, deleted: true, branch: { select: { businessType: true } } },
    });
    if (!target || target.deleted || target.role === "SUPER_ADMIN") return "الحساب غير موجود";
    // Two changes at once must not leave the shop without a manager
    await tx.$queryRaw`SELECT id FROM "Branch" WHERE id = ${target.branchId} FOR UPDATE`;
    if (role === "WAITER") {
      if (target.branch.businessType === "DEBT_BOOK") return LEDGER_ERROR;
      const otherManagers = await tx.user.count({
        where: { branchId: target.branchId, role: "ADMIN", active: true, deleted: false, id: { not: id } },
      });
      if (otherManagers === 0) return "لازم يضل بالمحل مدير واحد فعّال على الأقل";
    }
    await tx.user.update({ where: { id }, data: { role, maxDevices } });
    await tx.activityLog.create({
      data: {
        branchId: target.branchId,
        userId: admin.id,
        action: "MEMBER_UPDATED",
        entity: "User",
        entityId: id,
        details: { from: target.role, to: role, maxDevices },
      },
    });
    return null;
  });
  if (error) return { error };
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
  const wholeShop = fd.get("wholeShop") === "1";
  if (!id || id === admin.id) return;

  const target = await db.user.findUnique({ where: { id }, select: { id: true, role: true, branchId: true } });
  if (!target || target.role === "SUPER_ADMIN") return;

  await db.$transaction([
    // "wholeShop" stops every sign-in of the shop. Starting again only starts this one,
    // so a seller who was stopped on purpose stays stopped.
    ...(!active && wholeShop
      ? [
          db.user.updateMany({ where: { branchId: target.branchId, role: { not: "SUPER_ADMIN" } }, data: { active: false } }),
          db.session.deleteMany({ where: { user: { branchId: target.branchId, role: { not: "SUPER_ADMIN" } } } }),
        ]
      : [
          db.user.update({ where: { id }, data: { active } }),
          ...(!active ? [db.session.deleteMany({ where: { userId: id } })] : []),
        ]),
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

  // Deleting the shop removes its other sign-ins first, then the main one
  if (fd.get("wholeShop") === "1") {
    const others = await db.user.findMany({
      where: { branchId: target.branchId, id: { not: target.id }, role: { not: "SUPER_ADMIN" }, deleted: false },
      select: { id: true, role: true, branchId: true, username: true },
    });
    for (const other of others) await removeUser(other, admin.id);
  } else if (target.role === "ADMIN") {
    const otherManagers = await db.user.count({
      where: { branchId: target.branchId, role: "ADMIN", deleted: false, id: { not: target.id } },
    });
    if (otherManagers === 0) return;
  }
  await removeUser(target, admin.id);
  revalidatePath("/admin/users");
}

async function removeUser(
  target: { id: string; branchId: string; username: string },
  adminId: string,
): Promise<void> {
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
          userId: adminId,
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
          userId: adminId,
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
          userId: adminId,
          action: "SUBSCRIBER_DELETED",
          entity: "User",
          entityId: target.id,
          details: { username: target.username, hardDeleted: false },
        },
      });
    }
  });
}

export async function generateActivationCode(fd: FormData) {
  await requirePermission("users:manage");
  const plan = fd.get("plan") === "PRO" ? "PRO" : "BASIC";
  const cycle = fd.get("cycle") === "YEARLY" ? "YEARLY" : "MONTHLY";
  const durationDays = cycle === "YEARLY" ? 365 : 30;
  const maxDevices = SUBSCRIPTION_PLANS[plan].maxDevices;
  // 12 characters from a 32-letter alphabet (~60 bits) with no look-alike letters (0/O, 1/I/L).
  // Older CASH-XXXX-XXXX codes already handed out keep working: activation looks codes up as typed.
  const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  const code = `CASH-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;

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
        // Managers only: a stopped seller must not come back with a renewal
        where: { branchId: reqRow.branchId, role: "ADMIN", deleted: false },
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
    // Managers only: a stopped seller must not come back with a renewal
    where: { branchId, role: "ADMIN", deleted: false },
    data: { maxDevices: SUBSCRIPTION_PLANS[plan].maxDevices, active: true },
  });
  revalidatePath("/admin/users");
}

async function txOrDbBranch(branchId: string) {
  return db.branch.findUnique({ where: { id: branchId }, select: { subscriptionEndDate: true } });
}

/* ==================== Field Marketers (المسوقون الميدانيون) ==================== */

const marketerCreateSchema = z.object({
  name: z.string().trim().min(2).max(60),
  username: usernameSchema,
  password: z.string().min(8).max(200),
});

function buildMarketerGrants(fd: FormData): string[] {
  const grants: string[] = [];
  if (fd.get("canViewAdmin") === "1") grants.push("marketer:view_admin");
  if (fd.get("canViewStaff") === "1") grants.push("marketer:view_staff");
  if (grants.length === 0) grants.push("marketer:view_staff");
  // Marketers are strictly isolated to their own dummy demo account and never receive branch access grants.
  return Array.from(new Set(grants));
}

export async function createMarketer(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const parsed = marketerCreateSchema.safeParse({
    name: fd.get("name"),
    username: fd.get("username"),
    password: fd.get("password"),
  });
  if (!parsed.success) {
    return { error: "تحقق من البيانات: اسم المسوق، اسم دخول إنجليزي (3 أحرف+)، وكلمة مرور (8 أحرف+)" };
  }
  const { name, username, password } = parsed.data;
  const grants = buildMarketerGrants(fd);

  let createdUserId = "";
  let createdBranchId = "";
  try {
    const passwordHash = await hashPassword(password);
    await db.$transaction(async (tx) => {
      // Dedicated isolated dummy sandbox branch — contains only this FIELD_MARKETER user,
      // so it never appears among real/trial subscribers on /admin/users.
      const demoBranch = await tx.branch.create({
        data: {
          name: "عرض تجريبي · محل وبقالة",
          currency: "ILS",
          businessType: "SHOP",
          isTrial: false,
          subscriptionPlan: "PRO",
          isActive: true,
        },
        select: { id: true },
      });
      const created = await tx.user.create({
        data: {
          branchId: demoBranch.id,
          name,
          username,
          passwordHash,
          role: "FIELD_MARKETER",
          active: true,
          maxDevices: 3,
          grants,
        },
      });
      createdUserId = created.id;
      createdBranchId = demoBranch.id;
      await tx.activityLog.create({
        data: {
          branchId: null,
          userId: admin.id,
          action: "MARKETER_CREATED",
          entity: "User",
          entityId: created.id,
          details: { name, username, grants, isolatedDemo: true },
        },
      });
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { error: "اسم المستخدم مستخدم مسبقاً" };
    throw e;
  }

  // Seed default dummy items & invoices inside the new marketer's isolated demo branch.
  if (createdBranchId && createdUserId) {
    const { resetAndSeedMarketerDemoBranch } = await import("@/lib/marketer-demo");
    await resetAndSeedMarketerDemoBranch(createdBranchId, createdUserId, "SHOP").catch(() => undefined);
  }

  revalidatePath("/admin/users");
  return { ok: true };
}

export async function updateMarketer(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  const name = String(fd.get("name") ?? "").trim();
  const usernameParsed = usernameSchema.safeParse(fd.get("username"));
  if (!id || name.length < 2 || !usernameParsed.success) {
    return { error: "تحقق من الاسم واسم المستخدم (إنجليزي 3 أحرف+)" };
  }
  const grants = buildMarketerGrants(fd);

  const target = await db.user.findFirst({ where: { id, role: "FIELD_MARKETER", deleted: false } });
  if (!target) return { error: "حساب المسوق غير موجود" };

  try {
    await db.$transaction([
      db.user.update({
        where: { id },
        data: { name, username: usernameParsed.data, grants },
      }),
      db.activityLog.create({
        data: {
          branchId: null,
          userId: admin.id,
          action: "MARKETER_UPDATED",
          entity: "User",
          entityId: id,
          details: { name, username: usernameParsed.data, grants },
        },
      }),
    ]);
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return { error: "اسم المستخدم مستخدم مسبقاً" };
    throw e;
  }

  revalidatePath("/admin/users");
  return { ok: true };
}

export async function resetMarketerPassword(_prev: UserFormState, fd: FormData): Promise<UserFormState> {
  const admin = await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  const password = String(fd.get("password") ?? "");
  if (!id || password.length < 8) {
    return { error: "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل" };
  }

  const target = await db.user.findFirst({ where: { id, role: "FIELD_MARKETER", deleted: false } });
  if (!target) return { error: "حساب المسوق غير موجود" };

  const passwordHash = await hashPassword(password);
  await db.$transaction([
    db.user.update({ where: { id }, data: { passwordHash } }),
    db.session.deleteMany({ where: { userId: id } }),
    db.activityLog.create({
      data: {
        branchId: null,
        userId: admin.id,
        action: "MARKETER_PASSWORD_RESET",
        entity: "User",
        entityId: id,
      },
    }),
  ]);

  revalidatePath("/admin/users");
  return { ok: true };
}

export async function setMarketerActive(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  const active = fd.get("active") === "1";
  const target = await db.user.findFirst({ where: { id, role: "FIELD_MARKETER", deleted: false } });
  if (!target) return;

  await db.$transaction([
    db.user.update({ where: { id }, data: { active } }),
    ...(!active ? [db.session.deleteMany({ where: { userId: id } })] : []),
    db.activityLog.create({
      data: {
        branchId: null,
        userId: admin.id,
        action: active ? "MARKETER_ACTIVATED" : "MARKETER_DEACTIVATED",
        entity: "User",
        entityId: id,
      },
    }),
  ]);
  revalidatePath("/admin/users");
}

export async function deleteMarketer(fd: FormData): Promise<void> {
  const admin = await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  const target = await db.user.findFirst({ where: { id, role: "FIELD_MARKETER", deleted: false } });
  if (!target) return;

  await db.$transaction([
    db.session.deleteMany({ where: { userId: id } }),
    db.user.update({
      where: { id },
      data: { active: false, deleted: true, username: `deleted_${id}` },
    }),
    db.activityLog.create({
      data: {
        branchId: null,
        userId: admin.id,
        action: "MARKETER_DELETED",
        entity: "User",
        entityId: id,
        details: { username: target.username },
      },
    }),
  ]);
  revalidatePath("/admin/users");
}
