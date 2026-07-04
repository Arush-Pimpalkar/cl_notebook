// Single-password auth: a signed, expiring cookie proves the visitor knows the
// password. Uses Web Crypto (global `crypto`) so it runs in both the Edge
// middleware and Node route handlers. No external auth library.

export const AUTH_COOKIE = "clnb_auth";
export const TOKEN_TTL = 60 * 60 * 24 * 30; // 30 days

const enc = new TextEncoder();

function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return toB64url(new Uint8Array(sig));
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** `<exp>.<hmac(exp)>` — exp is a unix-seconds expiry. */
export async function createToken(secret: string, ttlSeconds: number): Promise<string> {
  const payload = String(Math.floor(Date.now() / 1000) + ttlSeconds);
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function verifyToken(token: string | undefined, secret: string): Promise<boolean> {
  if (!token) return false;
  const dot = token.lastIndexOf(".");
  if (dot < 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!safeEqual(sig, await hmac(secret, payload))) return false;
  const exp = Number(payload);
  return Number.isFinite(exp) && exp > Math.floor(Date.now() / 1000);
}

/** The HMAC secret: an explicit COOKIE_SECRET, else the password itself. */
export function authSecret(): string {
  return process.env.COOKIE_SECRET || process.env.APP_PASSWORD || "";
}
