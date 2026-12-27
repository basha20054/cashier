import { authenticateMobileBearer, loadBranchSnapshot, mobileJson, mobileOptions } from "@/lib/mobile-auth";

export function OPTIONS() {
  return mobileOptions();
}

export async function GET(req: Request) {
  const auth = await authenticateMobileBearer(req);
  if (auth instanceof Response) return auth;

  // "only=account" is the light check the app repeats to notice a role change
  const accountOnly = new URL(req.url).searchParams.get("only") === "account";
  const snapshot = accountOnly ? undefined : await loadBranchSnapshot(auth.branchId, auth);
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
  });
}
