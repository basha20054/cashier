import { randomBytes, scrypt as _scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// scrypt (built into Node: no native modules to compile). Stored as
// scrypt$N$r$p$salt$hash (base64), so parameters can be raised later.
const N = 32768, R = 8, P = 1, KEYLEN = 64;
const OPTS = (n: number, r: number, p: number): ScryptOptions => ({ N: n, r, p, maxmem: 128 * n * r * 2 });

function derive(password: string, salt: Buffer, n: number, r: number, p: number, keylen: number) {
  return new Promise<Buffer>((resolve, reject) =>
    _scrypt(password.normalize("NFKC"), salt, keylen, OPTS(n, r, p), (e, k) => (e ? reject(e) : resolve(k)))
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P, KEYLEN);
  return ["scrypt", N, R, P, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const key = await derive(password, Buffer.from(salt, "base64"), +n, +r, +p, expected.length);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

// Valid-format hash of nothing: verified against when the username does not exist,
// so response time does not reveal whether a username is real.
export const DUMMY_HASH = `scrypt$${N}$${R}$${P}$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(KEYLEN).toString("base64")}`;
