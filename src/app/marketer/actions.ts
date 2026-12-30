"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { marketerCanAccessBranch } from "@/lib/session";

export async function switchMarketerBranch(fd: FormData): Promise<void> {
  const user = await requireUser();
  if (user.baseRole !== "FIELD_MARKETER") {
    redirect("/");
  }

  const branchId = String(fd.get("branchId") ?? "").trim();
  const requestedRole = String(fd.get("viewRole") ?? "WAITER") === "ADMIN" ? "ADMIN" : "WAITER";
  if (!branchId) redirect("/marketer");

  const rawMarketer = await db.user.findUnique({
    where: { id: user.id },
    select: { active: true, deleted: true, role: true, grants: true },
  });
  if (!rawMarketer || !rawMarketer.active || rawMarketer.deleted || rawMarketer.role !== "FIELD_MARKETER") {
    redirect("/login");
  }

  if (!marketerCanAccessBranch(rawMarketer.grants, branchId)) {
    redirect("/marketer?e=" + encodeURIComponent("ليس لديك صلاحية الدخول إلى هذا الحساب"));
  }

  const branch = await db.branch.findUnique({
    where: { id: branchId },
    select: { id: true, name: true, isActive: true },
  });
  if (!branch || !branch.isActive) {
    redirect("/marketer?e=" + encodeURIComponent("الحساب غير متاح حالياً"));
  }

  const canAdmin = rawMarketer.grants.includes("marketer:view_admin");
  const canStaff = rawMarketer.grants.includes("marketer:view_staff");
  if (requestedRole === "ADMIN" && !canAdmin) {
    redirect("/marketer?e=" + encodeURIComponent("غير مسموح لك بواجهة المدير لهذا الحساب"));
  }
  if (requestedRole === "WAITER" && !canStaff && !canAdmin) {
    redirect("/marketer?e=" + encodeURIComponent("لا توجد واجهات مفعلة لحسابك"));
  }
  const effectiveViewRole = requestedRole === "ADMIN" && canAdmin ? "ADMIN" : canStaff ? "WAITER" : "ADMIN";

  await db.$transaction([
    db.session.update({
      where: { id: user.sessionId },
      data: { activeBranchId: branch.id, activeViewRole: effectiveViewRole },
    }),
    db.activityLog.create({
      data: {
        branchId: branch.id,
        userId: user.id,
        action: "MARKETER_SWITCHED_BRANCH",
        entity: "Branch",
        entityId: branch.id,
        details: { branchName: branch.name, viewRole: effectiveViewRole },
      },
    }),
  ]);

  redirect("/");
}

export async function switchMarketerRole(fd: FormData): Promise<void> {
  const user = await requireUser();
  if (user.baseRole !== "FIELD_MARKETER") redirect("/");

  const requestedRole = String(fd.get("viewRole") ?? "WAITER") === "ADMIN" ? "ADMIN" : "WAITER";
  if (requestedRole === "ADMIN" && !user.marketerCanAdmin) return;
  if (requestedRole === "WAITER" && !user.marketerCanStaff) return;

  await db.session.update({
    where: { id: user.sessionId },
    data: { activeViewRole: requestedRole },
  });
  redirect("/");
}

export async function exitMarketerBranch(): Promise<void> {
  const user = await requireUser();
  if (user.baseRole !== "FIELD_MARKETER") redirect("/");

  await db.session.update({
    where: { id: user.sessionId },
    data: { activeBranchId: null, activeViewRole: null },
  });
  redirect("/marketer");
}
