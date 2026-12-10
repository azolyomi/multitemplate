import { NextResponse, type NextRequest } from "next/server";
import { features, realMode } from "@/lib/config";
import { GOOGLE_STATE_COOKIE, startGoogleSignIn } from "@/lib/google-auth";

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  if (!realMode || !features.googleSignIn) return NextResponse.redirect(`${origin}/admin/login`);
  const { url, cookie } = await startGoogleSignIn(origin);
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_STATE_COOKIE, cookie, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/admin/auth",
    maxAge: 600,
  });
  return res;
}
