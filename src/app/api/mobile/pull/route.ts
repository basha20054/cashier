import { authenticateMobileBearer, loadBranchSnapshot, mobileJson, mobileOptions } from "@/lib/mobile-auth";

export function OPTIONS() {
  return mobileOptions();
}

export async function GET(req: Request) {
  const auth = await authenticateMobileBearer(req);
  if (auth instanceof Response) return auth;

  const snapshot = await loadBranchSnapshot(auth.branchId);
  return mobileJson({
    account: {
      id: auth.branchId,
      userId: auth.id,
      shopName: auth.branchName,
      ownerName: auth.name,
      username: auth.username,
      businessType: auth.businessType,
      currency: auth.currency,
      isTrial: auth.isTrial,
      trialExpiresAt: auth.trialExpiresAt,
      subscriptionPlan: auth.subscriptionPlan,
      subscriptionEndDate: auth.subscriptionEndDate,
      isActive: auth.isActive,
      subscriptionSig: auth.subscriptionSig,
    },
    snapshot,
  });
}
