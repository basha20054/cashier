// Connectivity check: tells apart "no internet / blocked" from "wrong URL" from "database problem".
// Run: npx tsx prisma/ping.ts   (prints no passwords or hostnames)
import { config } from "dotenv";
import net from "node:net";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

config({ path: ".env.local" });
config();

const redact = (s: string) => s.replace(/postgres(ql)?:\/\/[^\s'"]+/g, "postgresql://XXX").replace(/[\w.-]*neon\.tech/g, "HOST");

function tcp(url: string): Promise<string> {
  return new Promise((resolve) => {
    const u = new URL(url);
    const t0 = Date.now();
    const s = net.connect({ host: u.hostname, port: Number(u.port || 5432) });
    s.setTimeout(10000);
    s.on("connect", () => { s.destroy(); resolve(`OK (${Date.now() - t0}ms)`); });
    s.on("timeout", () => { s.destroy(); resolve("TIMEOUT: no internet or the network blocks port 5432"); });
    s.on("error", (e) => resolve("FAIL: " + redact(e.message)));
  });
}

async function query(url: string): Promise<string> {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, connectionTimeoutMillis: 15000 }) });
  const t0 = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return `OK (${Date.now() - t0}ms)`;
  } catch (e) {
    const lines = redact(String((e as Error).message)).split("\n").map((l) => l.trim()).filter(Boolean);
    return "FAIL: " + lines.slice(-3).join(" | ");
  } finally {
    await db.$disconnect();
  }
}

async function main() {
  for (const [name, key] of [["pooled", "DATABASE_URL"], ["direct", "DATABASE_URL_UNPOOLED"]] as const) {
    const url = process.env[key];
    if (!url) { console.log(`${name}: ${key} is missing from .env.local`); continue; }
    console.log(`${name} connection (TCP):`, await tcp(url));
    console.log(`${name} connection (query):`, await query(url));
  }
}
main();
