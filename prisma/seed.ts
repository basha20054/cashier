// One-time setup: creates the first branch and the first ADMIN. Run: npm run seed
import { config } from "dotenv";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/password";

config({ path: ".env.local" });
config();

async function main() {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  try {
    if ((await db.user.count()) > 0) {
      console.log("يوجد مستخدمون مسبقاً. لن يتم إنشاء شيء.");
      return;
    }
    const rl = readline.createInterface({ input: stdin, output: stdout });
    const branchName = (await rl.question("اسم الكافيه/الفرع: ")).trim() || "الفرع الرئيسي";
    const name = (await rl.question("اسمك: ")).trim();
    const username = (await rl.question("اسم المستخدم (حروف إنجليزية، مثال: admin): ")).trim().toLowerCase();
    const password = await rl.question("كلمة المرور (8 أحرف فأكثر): ");
    rl.close();
    if (name.length < 2 || !/^[a-z0-9._-]{3,30}$/.test(username) || password.length < 8) {
      console.log("بيانات غير صالحة. أعد المحاولة.");
      return;
    }
    const passwordHash = await hashPassword(password);
    await db.$transaction(async (tx) => {
      const branch = await tx.branch.create({ data: { name: branchName, currency: "ILS" } });
      const user = await tx.user.create({ data: { branchId: branch.id, name, username, passwordHash, role: "SUPER_ADMIN" } });
      await tx.activityLog.create({ data: { branchId: branch.id, userId: user.id, action: "SEED_SUPER_ADMIN", entity: "User", entityId: user.id } });
    });
    console.log("تم إنشاء المدير الأول. يمكنك الآن تسجيل الدخول.");
  } finally {
    await db.$disconnect();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
