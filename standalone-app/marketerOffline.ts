/**
 * Offline sign-in for field marketers. Marketers work where there is often no internet, so after
 * a sign-in with internet the phone keeps a salted PBKDF2 hash of the password (never the password)
 * and the demo account's token. With no internet, the same username and password open the demo again.
 * Only the demo works this way: real shop accounts always sign in on the server.
 */
const KEY = "cashier_marketer_offline_v1";
const ITERATIONS = 150_000;

type Saved = {
  username: string;
  salt: string;
  hash: string;
  accountId: string;
  token: string;
};

const toB64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const normalize = (u: string) => u.trim().toLowerCase();

async function derive(password: string, salt: Uint8Array): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const key = await subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: ITERATIONS }, key, 256);
  return toB64(bits);
}

/** After a marketer signs in with internet. */
export async function rememberMarketerOffline(username: string, password: string, accountId: string, token: string): Promise<void> {
  try {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await derive(password, salt);
    if (!hash) return;
    const saved: Saved = { username: normalize(username), salt: toB64(salt), hash, accountId, token };
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // No offline sign-in on this device; signing in with internet still works
  }
}

/** The saved demo account, if this username and password match the last sign-in with internet. */
export async function checkMarketerOffline(username: string, password: string): Promise<{ accountId: string; token: string } | null> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (!saved?.hash || saved.username !== normalize(username)) return null;
    const hash = await derive(password, fromB64(saved.salt));
    if (!hash || hash.length !== saved.hash.length) return null;
    let diff = 0;
    for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ saved.hash.charCodeAt(i);
    return diff === 0 ? { accountId: saved.accountId, token: saved.token } : null;
  } catch {
    return null;
  }
}

/** When the server says the account was stopped, or another account signs in on this phone. */
export function forgetMarketerOffline(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
