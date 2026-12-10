import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { isAllowed } from "@/lib/auth";
import { features, realMode } from "@/lib/config";
import { GOOGLE_STATE_COOKIE, finishGoogleSignIn } from "@/lib/google-auth";
import { SESSION_COOKIE, sealSession, sessionCookieOptions } from "@/lib/session";

// Google sends the person back here. Its redirect URI list must include <site>/admin/auth/callback.
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const params = req.nextUrl.searchParams;
  const code = params.get("code");
  if (!realMode || !features.googleSignIn || !code) return NextResponse.redirect(`${origin}/admin/login?error=google`);

  const jar = await cookies();
  const email = await finishGoogleSignIn(origin, code, params.get("state") ?? "", jar.get(GOOGLE_STATE_COOKIE)?.value);
  jar.delete({ name: GOOGLE_STATE_COOKIE, path: "/admin/auth" });

  if (!email) return NextResponse.redirect(`${origin}/admin/login?error=google`);
  if (!(await isAllowed(email))) {
    return NextResponse.redirect(`${origin}/admin/login?error=not-allowed&email=${encodeURIComponent(email)}`);
  }
  jar.set(SESSION_COOKIE, await sealSession(email), sessionCookieOptions);
  return NextResponse.redirect(`${origin}/admin`);
}
