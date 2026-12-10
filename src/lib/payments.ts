import "server-only";
import type Stripe from "stripe";
import { config } from "./config";
import { db } from "./db";
import { escapeHtml, sendEmail } from "./email";
import { money, stripe } from "./stripe";


// Stripe tells the webhook when something is paid, but a webhook can be missed. So the admin
// screens also ask Stripe about any bill still marked "sent" (a handful of quick calls at most).

export async function markInvoice(invoiceId: string, status: "paid" | "void", paidAt?: Date) {
  await (await db()).query(
    `update invoices set status = $2, paid_at = case when $2 = 'paid' then coalesce(paid_at, $3, now()) else paid_at end
     where stripe_invoice_id = $1 and status = 'sent'`,
    [invoiceId, status, paidAt ?? null],
  );
}

export async function syncOpenInvoices() {
  if (!config.stripeKey) return;
  try {
    const open = await (await db()).query<{ stripe_invoice_id: string }>(
      `select stripe_invoice_id from invoices where status = 'sent' and stripe_invoice_id is not null limit 20`,
    );
    await Promise.all(
      open.map(async ({ stripe_invoice_id: id }) => {
        const inv = await stripe().invoices.retrieve(id);
        const t = inv.status_transitions?.paid_at;
        if (inv.status === "paid") await markInvoice(id, "paid", t ? new Date(t * 1000) : undefined);
        else if (inv.status === "void" || inv.status === "uncollectible") await markInvoice(id, "void");
      }),
    );
  } catch (e) {
    console.error("[stripe] sync failed", e); // never block the page over this
  }
}

/** Records a finished Checkout purchase (from the webhook) and tells the admins. Safe to call twice. */
export async function recordOrder(s: Stripe.Checkout.Session) {
  if (s.payment_status !== "paid") return;
  const [row] = await (await db()).query<{ id: string }>(
    `insert into orders (stripe_session_id, plan, customer_name, customer_email, amount_cents, currency)
     values ($1, $2, $3, $4, $5, $6) on conflict (stripe_session_id) do nothing returning id`,
    [s.id, s.metadata?.plan ?? null, s.customer_details?.name ?? null, s.customer_details?.email ?? null, s.amount_total ?? 0, s.currency ?? "usd"],
  );
  if (!row) return;
  const who = [s.customer_details?.name, s.customer_details?.email].filter(Boolean).join(", ") || "Someone";
  const what = `${who} paid ${money(s.amount_total ?? 0, s.currency ?? "usd")} for ${s.metadata?.plan ?? "a plan"}.`;
  await sendEmail({ to: config.notifyEmails, subject: `New order: ${money(s.amount_total ?? 0)}`, text: what, html: `<p>${escapeHtml(what)}</p>` });
}
