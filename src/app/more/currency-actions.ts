"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";

const schema = z.enum(["ILS", "EUR"]);

export async function setBranchCurrency(fd: FormData): Promise<void> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return;
  const parsed = schema.safeParse(fd.get("currency"));
  if (!parsed.success) return;

  await db.branch.update({
    where: { id: user.branchId },
    data: { currency: parsed.data },
  });
  revalidatePath("/", "layout");
}
