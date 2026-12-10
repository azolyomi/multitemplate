import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { site } from "@/content/site";
import { isAllowed } from "@/lib/auth";
import { realMode } from "@/lib/config";
import { escapeHtml } from "@/lib/email";
import { redeemLoginLink } from "@/lib/email-login";
import { SESSION_COOKIE, sealSession, sessionCookieOptions } from "@/lib/session";

// The link in a sign-in email lands here. GET only shows a "Continue" button, because mail
// scanners open links by themselves and would otherwise use up the one-time link.
export function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") ?? "";
  const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in</title>
<body style="font-family:system-ui;display:grid;place-items:center;min-height:90vh;margin:0">
<form method="post" style="text-align:center"><h1 style="font-size:1.4rem">Sign in to ${escapeHtml(site.name)}</h1>
<input type="hidden" name="token" value="${escapeHtml(token)}">
<button style="font-size:1.1rem;padding:.8rem 2rem;border-radius:.8rem;border:0;background:#4f46e5;color:#fff;cursor:pointer">Continue</button></form>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const token = String((await req.formData()).get("token") ?? "");
  const email = realMode && token ? await redeemLoginLink(token) : null;
  if (!email || !(await isAllowed(email))) return NextResponse.redirect(`${origin}/admin/login?error=link`, 303);
  (await cookies()).set(SESSION_COOKIE, await sealSession(email), sessionCookieOptions);
  return NextResponse.redirect(`${origin}/admin`, 303);
}
