import "server-only";
import { config } from "./config";

// Google sign-in without a middleman (OAuth 2.0 authorization code flow with PKCE).
// We only need the person's verified email address; our own session cookie does the rest.

export const GOOGLE_STATE_COOKIE = "app_google";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

const b64url = (buf: ArrayBuffer | Uint8Array) => Buffer.from(buf as ArrayBuffer).toString("base64url");
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export const callbackUrl = (origin: string) => `${origin}/admin/auth/callback`;

/** Returns Google's sign-in URL and the value to keep in a short-lived cookie until Google sends them back. */
export async function startGoogleSignIn(origin: string) {
  const state = random();
  const verifier = random();
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: config.googleClientId!,
    redirect_uri: callbackUrl(origin),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), cookie: `${state}.${verifier}` };
}

/** Swaps Google's one-time code for the signed-in email address, or null if anything is off. */
export async function finishGoogleSignIn(origin: string, code: string, state: string, cookie: string | undefined) {
  const [expectedState, verifier] = (cookie ?? "").split(".");
  if (!expectedState || !verifier || expectedState !== state) return null;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId!,
      client_secret: config.googleClientSecret!,
      redirect_uri: callbackUrl(origin),
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  if (!res.ok) return null;
  const { id_token } = (await res.json()) as { id_token?: string };
  if (!id_token) return null;

  // The ID token came straight from Google's token endpoint over HTTPS, so its claims can be
  // read without checking the signature (OpenID Connect Core 3.1.3.7). We still check who it's for.
  try {
    const claims = JSON.parse(Buffer.from(id_token.split(".")[1], "base64url").toString()) as {
      iss?: string;
      aud?: string;
      email?: string;
      email_verified?: boolean;
      exp?: number;
    };
    const issOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
    if (!issOk || claims.aud !== config.googleClientId || !claims.email_verified) return null;
    if (!claims.exp || claims.exp * 1000 < Date.now()) return null;
    return claims.email?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}
