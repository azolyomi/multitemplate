import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { demoMode } from "@/lib/config";
import { DEMO_ADMIN } from "@/lib/demo-db";
import { SESSION_COOKIE, sealSession, sessionCookieOptions } from "@/lib/session";

// Demo mode only: sign in with sample data, no accounts needed.
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  if (!demoMode) return NextResponse.redirect(`${origin}/admin/login`);
  (await cookies()).set(SESSION_COOKIE, await sealSession(DEMO_ADMIN), sessionCookieOptions);
  return NextResponse.redirect(`${origin}/admin`);
}
