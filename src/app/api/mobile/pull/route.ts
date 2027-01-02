import { authenticateMobileBearer, loadBranchSnapshot, mobileJson, mobileOptions } from "@/lib/mobile-auth";
import { listNoticesForBranch } from "@/lib/notices";

export function OPTIONS() {
  return mobileOptions();
}

export async function GET(req: Request) {
  const auth = await authenticateMobileBearer(req);
  if (auth instanceof Response) return auth;

  // Field marketers stay strictly in their local offline demo sandbox — never pull real branch data.
  if (auth.role === "FIELD_MARKETER") {
    const canAdmin = auth.grants.includes("marketer:view_admin");
    const canStaff = auth.grants.includes("marketer:view_staff");
    return mobileJson({
      account: {
        id: `marketer-demo-${auth.id}`,
        userId: auth.id,
        ownerName: auth.name,
        phone: auth.phone,
        username: auth.username,
        isMarketer: true,
        marketerCanAdmin: canAdmin,
        marketerCanStaff: canStaff,
        isActive: true,
      },
    });
  }

  // "only=account" is the light check the app repeats to notice a role change
  const accountOnly = new URL(req.url).searchParams.get("only") === "account";
  const [snapshot, notices] = await Promise.all([
    accountOnly ? undefined : loadBranchSnapshot(auth.branchId, auth),
    // The platform owner's messages ride along with the regular check, for the bell in the app
    listNoticesForBranch(auth.branchId).catch(() => []),
  ]);
  return mobileJson({
    account: {
      id: auth.branchId,
      userId: auth.id,
      shopName: auth.branchName,
      ownerName: auth.name,
      phone: auth.phone,
      username: auth.username,
      role: auth.role,
      businessType: auth.businessType,
      currency: auth.currency,
      isTrial: auth.isTrial,
      trialExpiresAt: auth.trialExpiresAt,
      subscriptionPlan: auth.subscriptionPlan,
      subscriptionEndDate: auth.subscriptionEndDate,
      isActive: auth.isActive,
      subscriptionSig: auth.subscriptionSig,
      createdAt: auth.createdAt,
    },
    snapshot,
    notices,
  });
}
