import { getAccount } from "@/lib/auth";
import { apiJson } from "@/lib/server";

export async function GET(request: Request) {
  return apiJson({ account: await getAccount(request) });
}
