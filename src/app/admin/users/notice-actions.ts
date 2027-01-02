"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { createNotice, deleteNotice } from "@/lib/notices";

export type NoticeFormState = { ok?: string; error?: string } | null;

const schema = z.object({
  kind: z.enum(["UPDATE", "INFO", "WARNING"]),
  target: z.string().trim().min(1),
  title: z.string().trim().min(2, "اكتب عنواناً للإشعار").max(80, "العنوان طويل (80 حرف كحد أقصى)"),
  body: z.string().trim().max(500, "النص طويل (500 حرف كحد أقصى)"),
  link: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "الرابط لازم يبدأ بـ https://"),
});

/** The platform owner sends a message to every shop or to one shop; it shows in their bell. */
export async function sendNoticeAction(_prev: NoticeFormState, fd: FormData): Promise<NoticeFormState> {
  const admin = await requirePermission("users:manage");
  const parsed = schema.safeParse({
    kind: fd.get("kind"),
    target: fd.get("target"),
    title: fd.get("title") ?? "",
    body: fd.get("body") ?? "",
    link: fd.get("link") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "بيانات الإشعار غير صالحة" };
  const d = parsed.data;

  let targetBranchId: string | null = null;
  if (d.target !== "ALL") {
    const branch = await db.branch.findUnique({ where: { id: d.target }, select: { id: true } });
    if (!branch) return { error: "المحل غير موجود" };
    targetBranchId = branch.id;
  }

  await createNotice({
    ownerBranchId: admin.branchId,
    targetBranchId,
    kind: d.kind,
    title: d.title,
    body: d.body,
    link: d.link || null,
  });
  revalidatePath("/admin/users");
  return { ok: targetBranchId ? "انبعث الإشعار للمحل" : "انبعث الإشعار لكل المحلات" };
}

export async function deleteNoticeAction(fd: FormData) {
  await requirePermission("users:manage");
  const id = String(fd.get("id") ?? "");
  if (/^[0-9a-f-]{36}$/i.test(id)) await deleteNotice(id);
  revalidatePath("/admin/users");
}
