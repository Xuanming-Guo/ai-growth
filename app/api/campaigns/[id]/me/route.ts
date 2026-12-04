import { getAccount } from "@/lib/auth";
import { applicationFor } from "@/lib/campaign-data";
import { apiJson } from "@/lib/server";

/** The signed-in creator's status on this campaign: not applied, applied, approved or passed. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const account = await getAccount(request);
  if (!account) return apiJson({ status: null, signedIn: false });
  const application = await applicationFor((await context.params).id, account.id);
  return apiJson({ status: application?.status || null, handle: application?.handle || null, signedIn: true });
}
