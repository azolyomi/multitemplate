import "server-only";
import { config } from "./config";

/** Sends an email through Resend. Returns false (and never throws) when it can't. */
export async function sendEmail(msg: { to: string[]; subject: string; text: string; html?: string; replyTo?: string }): Promise<boolean> {
  if (!config.resendKey || msg.to.length === 0) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.emailFrom, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html, reply_to: msg.replyTo }),
    });
    if (!res.ok) console.error("[email] Resend said", res.status, await res.text());
    return res.ok;
  } catch (e) {
    console.error("[email] failed", e);
    return false;
  }
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
