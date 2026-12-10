import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { site } from "@/content/site";
import { db } from "./db";
import { sendEmail } from "./email";

// Sign in with a one-time link by email. Works as soon as Resend is connected, so a new project
// needs no Google setup at all. Only allow-listed addresses get a link; others get nothing.

const MINUTES = 15;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function sendLoginLink(email: string, origin: string) {
  const q = (await db()).query;
  const [allowed] = await q(`select 1 from admin_emails where email = $1`, [email]);
  if (!allowed) return; // say nothing either way, so the form can't be used to probe the list
  const token = randomBytes(32).toString("base64url");
  await q(`delete from login_links where expires_at < now()`);
  await q(`insert into login_links (token_hash, email, expires_at) values ($1, $2, now() + make_interval(mins => $3))`, [
    hash(token),
    email,
    MINUTES,
  ]);
  const url = `${origin}/admin/auth/email?token=${token}`;
  await sendEmail({
    to: [email],
    subject: `Sign in to ${site.name}`,
    text: `Open this link to sign in. It works once, for ${MINUTES} minutes:\n\n${url}\n\nIf you didn't ask for it, ignore this email.`,
    html: `<p>Open this link to sign in. It works once, for ${MINUTES} minutes.</p><p><a href="${url}">Sign in to ${site.name}</a></p><p>If you didn't ask for it, ignore this email.</p>`,
  });
}

/** Uses up the link and returns its email, or null if it's unknown, used or expired. */
export async function redeemLoginLink(token: string) {
  const [row] = await (await db()).query<{ email: string }>(
    `update login_links set used_at = now() where token_hash = $1 and used_at is null and expires_at > now() returning email`,
    [hash(token)],
  );
  return row?.email ?? null;
}
