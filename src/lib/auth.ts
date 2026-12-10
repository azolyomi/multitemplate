import "server-only";
import { redirect } from "next/navigation";
import { db } from "./db";
import { readSession } from "./session";

export type Admin = { email: string };

/** The signed-in admin, or null. Checks the allow-list every time, so removing someone takes effect at once. */
export async function getAdmin(): Promise<Admin | null> {
  const s = await readSession();
  if (!s) return null;
  if (!(await isAllowed(s.email))) return null;
  return { email: s.email };
}

export async function requireAdmin(): Promise<Admin> {
  const a = await getAdmin();
  if (!a) redirect("/admin/login");
  return a;
}

export async function isAllowed(email: string) {
  const rows = await (await db()).query(`select 1 from admin_emails where email = $1`, [email.trim().toLowerCase()]);
  return rows.length > 0;
}
