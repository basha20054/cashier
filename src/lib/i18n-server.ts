import "server-only";
import { cookies } from "next/headers";
import { normalizeLang, type Lang } from "./i18n";

export const LANG_COOKIE = "cashier_lang";

export async function getLang(): Promise<Lang> {
  const val = (await cookies()).get(LANG_COOKIE)?.value;
  return normalizeLang(val);
}
