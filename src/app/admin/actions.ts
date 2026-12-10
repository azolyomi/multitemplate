"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { config, features } from "@/lib/config";
import { GALLERY_TAG } from "@/lib/data/public";
import { db } from "@/lib/db";
import { sendLoginLink } from "@/lib/email-login";
import { presignUpload } from "@/lib/r2";
import { SESSION_COOKIE } from "@/lib/session";
import { stripe } from "@/lib/stripe";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const q = async <T = Record<string, unknown>>(text: string, params?: unknown[]) => (await db()).query<T>(text, params);

// ---------- Sign in / out ----------

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/admin/login");
}

export type LinkState = { sent?: string; error?: string };

export async function requestLoginLink(_prev: LinkState, f: FormData): Promise<LinkState> {
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: "That doesn't look like an email address." };
  const h = await headers();
  // Production links always use SITE_URL (never a request header). Elsewhere (localhost, previews)
  // the link goes back to the address the form was used on.
  const here = `${h.get("x-forwarded-proto") ?? (h.get("host")?.startsWith("localhost") ? "http" : "https")}://${h.get("host")}`;
  const origin = config.deployContext === "production" && config.siteUrl ? config.siteUrl : here;
  await sendLoginLink(email, origin);
  return { sent: email };
}

// ---------- People who can sign in ----------

export type AddState = { error?: string; added?: string };

export async function addAdminEmail(_prev: AddState, f: FormData): Promise<AddState> {
  const me = await requireAdmin();
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { error: "That doesn't look like an email address." };
  await q(`insert into admin_emails (email, added_by) values ($1, $2) on conflict do nothing`, [email, me.email]);
  refresh();
  return { added: email };
}

export async function removeAdminEmail(email: string) {
  const me = await requireAdmin();
  if (email === me.email) return; // you can never lock yourself out
  if (config.adminEmails.includes(email)) return; // comes back from ADMIN_EMAILS on the next start anyway
  await q(`delete from admin_emails where email = $1`, [email]);
  refresh();
}

// ---------- Messages ----------

export async function setArchived(id: string, archived: boolean) {
  await requireAdmin();
  await q(`update inquiries set archived_at = ${archived ? "now()" : "null"} where id = $1`, [id]);
  refresh();
}

// ---------- Invoices ----------

export type InvoiceState = { error?: string; ok?: boolean; /** changes on every success, to reset the form */ n?: number };

export async function createInvoice(_prev: InvoiceState, f: FormData): Promise<InvoiceState> {
  await requireAdmin();
  const name = String(f.get("name") ?? "").trim().slice(0, 120);
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  const description = String(f.get("description") ?? "").trim().slice(0, 500);
  const amount = Math.round(Number(String(f.get("amount") ?? "").replace(/[$,\s]/g, "")) * 100);
  const dueDays = Math.min(Math.max(parseInt(String(f.get("due") ?? "14"), 10) || 14, 1), 90);
  const inquiryId = String(f.get("inquiry") ?? "") || null;
  const send = f.get("send") === "stripe";
  if (!name || !EMAIL_RE.test(email) || !description) return { error: "Please fill in the name, email and what it's for." };
  if (!Number.isFinite(amount) || amount < 50) return { error: "Please type an amount of at least $0.50." };
  if (send && !features.payments) return { error: "Connect Stripe to send bills online (run npm run setup with STRIPE_SECRET_KEY)." };

  const [row] = await q<{ id: string }>(
    `insert into invoices (inquiry_id, customer_name, customer_email, description, amount_cents, status, method)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [inquiryId, name, email, description, amount, send ? "sent" : "draft", send ? "stripe" : null],
  );
  if (send) {
    try {
      const s = stripe();
      const key = row.id;
      const found = await s.customers.list({ email, limit: 1 });
      const customer = found.data[0]?.id ?? (await s.customers.create({ name, email }, { idempotencyKey: `cust-${key}` })).id;
      const inv = await s.invoices.create(
        { customer, collection_method: "send_invoice", days_until_due: dueDays, auto_advance: false, description, metadata: { invoice_id: key } },
        { idempotencyKey: `inv-${key}` },
      );
      await s.invoiceItems.create({ customer, invoice: inv.id, amount, currency: "usd", description }, { idempotencyKey: `item-${key}` });
      const fin = await s.invoices.finalizeInvoice(inv.id!);
      await s.invoices.sendInvoice(fin.id!);
      await q(`update invoices set stripe_customer_id = $1, stripe_invoice_id = $2, hosted_url = $3 where id = $4`, [
        customer, fin.id, fin.hosted_invoice_url ?? null, key,
      ]);
    } catch (e) {
      console.error("[stripe] send invoice", e);
      await q(`delete from invoices where id = $1`, [row.id]);
      return { error: "Stripe didn't accept that bill. Check the details and try again." };
    }
  }
  refresh();
  return { ok: true, n: Date.now() };
}

export async function markPaid(id: string, method: string) {
  await requireAdmin();
  await q(`update invoices set status = 'paid', method = $2, paid_at = now() where id = $1 and status in ('draft', 'sent')`, [id, method]);
  refresh();
}

export async function voidInvoice(id: string) {
  await requireAdmin();
  const [inv] = await q<{ stripe_invoice_id: string | null; status: string }>(`select stripe_invoice_id, status from invoices where id = $1`, [id]);
  if (!inv || inv.status === "paid") return;
  if (inv.stripe_invoice_id && features.payments) {
    try {
      await stripe().invoices.voidInvoice(inv.stripe_invoice_id);
    } catch (e) {
      console.error("[stripe] void", e);
    }
  }
  await q(`update invoices set status = 'void' where id = $1`, [id]);
  refresh();
}

// ---------- Files (Cloudflare R2) ----------

export async function startUpload(name: string, contentType: string, size: number) {
  await requireAdmin();
  if (!features.files) throw new Error("Connect Cloudflare R2 to upload files.");
  const safe = name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file";
  const key = `uploads/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID().slice(0, 8)}-${safe}`;
  const { uploadUrl, publicUrl } = await presignUpload(key, contentType || "application/octet-stream");
  return { uploadUrl, publicUrl, key, name, contentType, size };
}

export async function finishUpload(f: { key: string; publicUrl: string; name: string; contentType: string; size: number }) {
  await requireAdmin();
  await q(`insert into files (r2_key, url, name, content_type, size_bytes) values ($1, $2, $3, $4, $5) on conflict do nothing`, [
    f.key, f.publicUrl, f.name.slice(0, 200), f.contentType || "application/octet-stream", f.size,
  ]);
  refresh();
}

export async function setPublic(id: string, value: boolean) {
  await requireAdmin();
  await q(`update files set public = $2 where id = $1`, [id, value]);
  updateTag(GALLERY_TAG);
  refresh();
}

export async function deleteFile(id: string) {
  await requireAdmin();
  // The object stays in R2 (cheap, and recoverable); it just leaves the list and the site.
  await q(`delete from files where id = $1`, [id]);
  updateTag(GALLERY_TAG);
  refresh();
}
