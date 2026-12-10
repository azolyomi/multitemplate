import Link from "next/link";
import { card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { features } from "@/lib/config";
import { db } from "@/lib/db";
import { syncOpenInvoices } from "@/lib/payments";
import { money } from "@/lib/stripe";
import { AdminShell } from "./shell";

export default async function Overview() {
  const admin = await requireAdmin();
  await syncOpenInvoices();
  const [s] = await (await db()).query<{ unread: number; open_cents: number; paid30: number; orders30: number }>(`
    select
      (select count(*)::int from inquiries where read_at is null and archived_at is null) as unread,
      (select coalesce(sum(amount_cents), 0)::int from invoices where status = 'sent') as open_cents,
      (select coalesce(sum(amount_cents), 0)::int from invoices where status = 'paid' and paid_at > now() - interval '30 days') as paid30,
      (select coalesce(sum(amount_cents), 0)::int from orders where created_at > now() - interval '30 days') as orders30`);

  const tiles = [
    { href: "/admin/messages", label: "New messages", value: String(s.unread) },
    { href: "/admin/invoices", label: "Waiting to be paid", value: money(s.open_cents) },
    { href: "/admin/invoices", label: "Came in, last 30 days", value: money(s.paid30 + s.orders30) },
  ];
  const off = Object.entries(features).filter(([, on]) => !on).length;

  return (
    <AdminShell title="Overview" email={admin.email}>
      <ul className="grid gap-4 sm:grid-cols-3">
        {tiles.map((t) => (
          <li key={t.label}>
            <Link href={t.href} className={`${card} block transition hover:ring-brand`}>
              <span className="text-sm text-muted">{t.label}</span>
              <span className="mt-1 block text-3xl font-bold">{t.value}</span>
            </Link>
          </li>
        ))}
      </ul>
      {off > 0 && (
        <p className="mt-6 text-sm text-muted">
          {off} integration{off === 1 ? " is" : "s are"} not connected. <Link href="/admin/integrations" className="text-brand hover:underline">See which</Link>.
        </p>
      )}
    </AdminShell>
  );
}
