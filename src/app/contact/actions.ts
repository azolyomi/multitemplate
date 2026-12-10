"use server";

import { site } from "@/content/site";
import { config } from "@/lib/config";
import { db, dbAvailable } from "@/lib/db";
import { escapeHtml, sendEmail } from "@/lib/email";

export type ContactState = { ok: boolean; error?: string };

const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);

export async function submitContact(_prev: ContactState, f: FormData): Promise<ContactState> {
  // Bots fill in the hidden "website" field. Pretend it worked.
  if (str(f, "website")) return { ok: true };

  const name = str(f, "name", 120);
  const email = str(f, "email", 200).toLowerCase();
  const message = str(f, "message", 5000);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
    return { ok: false, error: "Please fill in your name, a valid email and a message." };
  }
  const phone = str(f, "phone", 40) || null;
  const planId = str(f, "plan", 40);
  const plan = site.plans.find((p) => p.id === planId);

  let saved = false;
  if (dbAvailable()) {
    try {
      const q = (await db()).query;
      const [{ n }] = await q<{ n: number }>(
        `select count(*)::int as n from inquiries where email = $1 and created_at > now() - interval '1 hour'`,
        [email],
      );
      if (n >= 5) return { ok: true }; // quietly ignore floods
      await q(`insert into inquiries (name, email, phone, plan, message) values ($1, $2, $3, $4, $5)`, [
        name, email, phone, plan?.id ?? null, message,
      ]);
      saved = true;
    } catch (e) {
      console.error("[contact] could not save", e);
    }
  }

  const lines = [`From: ${name} <${email}>`, phone ? `Phone: ${phone}` : null, plan ? `Plan: ${plan.name}` : null, "", message].filter(
    (l): l is string => l !== null,
  );
  const link = config.siteUrl ? `${config.siteUrl}/admin/messages` : "";
  const emailed = await sendEmail({
    to: config.notifyEmails,
    subject: `New message from ${name}`,
    text: `${lines.join("\n")}${link ? `\n\nSee all messages: ${link}` : ""}`,
    html: `<p>${lines.map(escapeHtml).join("<br>")}</p>${link ? `<p><a href="${link}">See all messages</a></p>` : ""}`,
    replyTo: email,
  });

  if (!saved && !emailed) {
    return { ok: false, error: `Sorry, your message didn't go through. Please try again in a few minutes.` };
  }
  return { ok: true };
}
