"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { normalizeLang } from "@/lib/i18n";
import { LANG_COOKIE } from "@/lib/i18n-server";

export async function setLanguage(fd: FormData): Promise<void> {
  const lang = normalizeLang(String(fd.get("lang") ?? "ar"));
  (await cookies()).set(LANG_COOKIE, lang, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}
