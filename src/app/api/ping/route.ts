import { connection } from "next/server";
import { config } from "@/lib/config";
import { db } from "@/lib/db";

// Touched daily by netlify/functions/keep-awake.mts so a free Supabase project never pauses.
export async function GET() {
  await connection();
  if (!config.dbUrl) return Response.json({ ok: false, reason: "no database" });
  await (await db()).query("select 1");
  return Response.json({ ok: true });
}
