import { card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { features } from "@/lib/config";
import { db } from "@/lib/db";
import { syncOpenInvoices } from "@/lib/payments";
import { money, stripeMode } from "@/lib/stripe";
import { markPaid, voidInvoice } from "../actions";
import { AdminShell, Empty, badge, formatDate } from "../shell";
import { NewInvoiceForm } from "./NewInvoiceForm";

type Inv = {
  id: string; customer_name: string; customer_email: string; description: string; amount_cents: number;
  status: "draft" | "sent" | "paid" | "void"; method: string | null; hosted_url: string | null; paid_at: string | null; created_at: string;
};
type Order = { id: string; plan: string | null; customer_name: string | null; customer_email: string | null; amount_cents: number; created_at: string };

const TONE = { draft: "grey", sent: "amber", paid: "green", void: "red" } as const;
const LABEL = { draft: "Not sent", sent: "Waiting", paid: "Paid", void: "Cancelled" } as const;

export default async function Invoices({ searchParams }: PageProps<"/admin/invoices">) {
  const admin = await requireAdmin();
  await syncOpenInvoices();
  const sp = await searchParams;
  const q = (await db()).query;
  const [invoices, orders] = await Promise.all([
    q<Inv>(`select * from invoices order by created_at desc limit 200`),
    q<Order>(`select * from orders order by created_at desc limit 50`),
  ]);
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const mode = stripeMode();

  return (
    <AdminShell title="Invoices" email={admin.email}>
      {mode === "test" && <p className="mb-4 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900">Stripe is in test mode: bills and payments are pretend.</p>}
      <details className={`${card} mb-8`} open={Boolean(str("email"))}>
        <summary className="cursor-pointer font-semibold">New bill</summary>
        <NewInvoiceForm canSend={features.payments} name={str("name")} email={str("email")} inquiry={str("inquiry")} />
      </details>

      {invoices.length === 0 ? (
        <Empty>No bills yet.</Empty>
      ) : (
        <ul className="space-y-3">
          {invoices.map((i) => (
            <li key={i.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="font-semibold">{i.customer_name} <span className="font-normal text-muted">· {money(i.amount_cents)}</span></p>
                <p className="truncate text-sm text-muted">{i.description} · {formatDate(i.created_at)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={badge(TONE[i.status])}>{LABEL[i.status]}{i.status === "paid" && i.method ? ` (${i.method})` : ""}</span>
                {i.hosted_url && <a href={i.hosted_url} target="_blank" rel="noopener" className="text-brand hover:underline">Stripe page</a>}
                {(i.status === "draft" || i.status === "sent") && (
                  <>
                    <form action={markPaid.bind(null, i.id, "check")}><button className="text-brand hover:underline">Got a check</button></form>
                    <form action={markPaid.bind(null, i.id, "cash")}><button className="text-brand hover:underline">Got cash</button></form>
                    <form action={voidInvoice.bind(null, i.id)}><button className="text-red-700 hover:underline">Cancel</button></form>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 mb-4 text-xl font-bold">Online purchases</h2>
      {orders.length === 0 ? (
        <Empty>No purchases yet. &quot;Buy now&quot; payments from the pricing section show up here.</Empty>
      ) : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.id} className={`${card} flex justify-between gap-3 text-sm`}>
              <span><strong>{o.customer_name ?? o.customer_email ?? "Someone"}</strong> · {o.plan}</span>
              <span>{money(o.amount_cents)} · {formatDate(o.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
