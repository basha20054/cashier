"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";

const schema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(200),
  confirmPassword: z.string().min(8).max(200),
});

export type PasswordState = { error?: string; ok?: boolean } | undefined;

export async function changeOwnPassword(_prev: PasswordState, fd: FormData): Promise<PasswordState> {
  const sessionUser = await requireUser();
  if (sessionUser.isTrial) {
    return { error: "تغيير كلمة المرور غير متاح في الحساب التجريبي" };
  }
  const parsed = schema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) {
    return { error: "كلمة المرور الجديدة يجب أن تكون 8 أحرف فأكثر" };
  }
  const { currentPassword, newPassword, confirmPassword } = parsed.data;
  if (newPassword !== confirmPassword) {
    return { error: "كلمتا المرور غير متطابقتين" };
  }

  const user = await db.user.findUnique({ where: { id: sessionUser.id } });
  if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) {
    return { error: "كلمة المرور الحالية غير صحيحة" };
  }

  const passwordHash = await hashPassword(newPassword);
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { passwordHash } }),
    db.activityLog.create({
      data: {
        branchId: user.branchId,
        userId: user.id,
        action: "PASSWORD_CHANGED",
        entity: "User",
        entityId: user.id,
      },
    }),
  ]);

  return { ok: true };
}
