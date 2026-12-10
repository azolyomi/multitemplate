import "server-only";
import { cookies } from "next/headers";
import { config, demoMode } from "./config";

// Our own signed session cookie, set after Google or an email link proves who you are.
// It lasts 30 days on the device.

export const SESSION_COOKIE = "app_session";
export const SESSION_DAYS = 30;

type Session = { email: string; exp: number };

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) => Buffer.from(buf as ArrayBuffer).toString("base64url");

function secret() {
  if (config.sessionSecret) return config.sessionSecret;
  if (demoMode) return "demo-mode-only-secret";
  throw new Error("SESSION_SECRET is not set");
}

async function hmac(data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function sealSession(email: string) {
  const body = b64url(enc.encode(JSON.stringify({ email, exp: Date.now() + SESSION_DAYS * 864e5 } satisfies Session)));
  return `${body}.${await hmac(body)}`;
}

export async function readSession(): Promise<Session | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  const expected = await hmac(body);
  if (expected.length !== sig.length || !timingSafe(expected, sig)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    return s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

function timingSafe(a: string, b: string) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_DAYS * 86400,
};
