import { notFound } from "next/navigation";
import { btnPrimary, btnSecondary, card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { setArchived } from "../../actions";
import { AdminShell, backLink, formatDate } from "../../shell";

type Row = { id: string; name: string; email: string; phone: string | null; plan: string | null; message: string; archived_at: string | null; created_at: string };

export default async function Message({ params }: PageProps<"/admin/messages/[id]">) {
  const admin = await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const q = (await db()).query;
  const [m] = await q<Row>(`update inquiries set read_at = coalesce(read_at, now()) where id = $1 returning *`, [id]);
  if (!m) notFound();
  const archive = setArchived.bind(null, m.id, !m.archived_at);
  const invoiceHref = `/admin/invoices?${new URLSearchParams({ name: m.name, email: m.email, inquiry: m.id })}`;

  return (
    <AdminShell title={m.name} email={admin.email} actions={backLink("/admin/messages", "Messages")}>
      <div className={card}>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-muted">Email</dt>
          <dd><a href={`mailto:${m.email}`} className="text-brand hover:underline">{m.email}</a></dd>
          {m.phone && (<><dt className="text-muted">Phone</dt><dd><a href={`tel:${m.phone}`}>{m.phone}</a></dd></>)}
          {m.plan && (<><dt className="text-muted">Interested in</dt><dd>{m.plan}</dd></>)}
          <dt className="text-muted">Sent</dt>
          <dd>{formatDate(m.created_at)}</dd>
        </dl>
        <p className="mt-5 whitespace-pre-line">{m.message}</p>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <a href={`mailto:${m.email}?subject=${encodeURIComponent("Re: your message")}`} className={btnPrimary}>Reply by email</a>
        <a href={invoiceHref} className={btnSecondary}>Send a bill</a>
        <form action={archive}>
          <button className={btnSecondary}>{m.archived_at ? "Move to inbox" : "Archive"}</button>
        </form>
      </div>
    </AdminShell>
  );
}
