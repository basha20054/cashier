"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { BusinessType } from "@/lib/business";
import {
  MARKETER_DEMO_BUSINESS_TYPES,
  ensureMarketerDemoBranch,
  isBranchIsolatedForMarketer,
  resetAndSeedMarketerDemoBranch,
} from "@/lib/marketer-demo";

function parseBusinessType(raw: string): BusinessType | null {
  return (MARKETER_DEMO_BUSINESS_TYPES as readonly string[]).includes(raw)
    ? (raw as BusinessType)
    : null;
}

export async function enterMarketerDemo(fd: FormData): Promise<void> {
  const user = await requireUser();
  if (user.baseRole !== "FIELD_MARKETER") {
    redirect("/");
  }

  const businessType = parseBusinessType(String(fd.get("businessType") ?? "").trim());
  const requestedRole = String(fd.get("viewRole") ?? "WAITER") === "ADMIN" ? "ADMIN" : "WAITER";
  if (!businessType) {
    redirect("/marketer?e=" + encodeURIComponent("اختر نوع الواجهة المطلوبة"));
  }

  const rawMarketer = await db.user.findUnique({
    where: { id: user.id },
    select: { id: true, active: true, deleted: true, role: true, grants: true },
  });
  if (!rawMarketer || !rawMarketer.active || rawMarketer.deleted || rawMarketer.role !== "FIELD_MARKETER") {
    redirect("/login");
  }

  const canAdmin = rawMarketer.grants.includes("marketer:view_admin");
  const canStaff = rawMarketer.grants.includes("marketer:view_staff");
  if (requestedRole === "ADMIN" && !canAdmin) {
    redirect("/marketer?e=" + encodeURIComponent("غير مسموح لك بواجهة المدير"));
  }
  if (requestedRole === "WAITER" && businessType === "DEBT_BOOK" && !canAdmin) {
    redirect("/marketer?e=" + encodeURIComponent("واجهة دفتر الديون متاحة للمدير فقط"));
  }
  if (requestedRole === "WAITER" && !canStaff && !canAdmin) {
    redirect("/marketer?e=" + encodeURIComponent("لا توجد واجهات مفعّلة لحسابك"));
  }

  const effectiveViewRole =
    businessType === "DEBT_BOOK"
      ? "ADMIN"
      : requestedRole === "ADMIN" && canAdmin
        ? "ADMIN"
        : canStaff
          ? "WAITER"
          : "ADMIN";

  let errorRedirect: string | null = null;
  try {
    const { branchId, isNewOrSwitched } = await ensureMarketerDemoBranch(rawMarketer.id, businessType);

    const [productCount, debtorCount, invoiceCount] = await Promise.all([
      db.product.count({ where: { branchId } }),
      db.debtor.count({ where: { branchId } }),
      db.invoice.count({ where: { branchId } }),
    ]);
    const needsSeed = isNewOrSwitched || (productCount === 0 && debtorCount === 0 && invoiceCount === 0);

    if (needsSeed) {
      await resetAndSeedMarketerDemoBranch(branchId, rawMarketer.id, businessType);
    }

    await db.session.update({
      where: { id: user.sessionId },
      data: { activeBranchId: branchId, activeViewRole: effectiveViewRole },
    });
  } catch (err) {
    console.error("enterMarketerDemo failed:", err);
    errorRedirect = "تعذر تجهيز العرض الوهمي الآن. حاول مرة أخرى.";
  }

  if (errorRedirect) {
    redirect("/marketer?e=" + encodeURIComponent(errorRedirect));
  }

  redirect("/");
}

export async function resetMarketerDemo(): Promise<void> {
  const user = await requireUser();
  if (user.baseRole !== "FIELD_MARKETER") redirect("/");

  const marketer = await db.user.findUnique({
    where: { id: user.id },
    select: { id: true, branchId: true },
  });
  if (!marketer) redirect("/login");

  const safe = await isBranchIsolatedForMarketer(marketer.branchId, marketer.id);
  if (!safe) {
    redirect("/marketer");
  }

  const branch = await db.branch.findUnique({
    where: { id: marketer.branchId },
    select: { id: true, businessType: true },
  });
  if (!branch) redirect("/marketer");

  await resetAndSeedMarketerDemoBranch(branch.id, marketer.id, branch.businessType);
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
