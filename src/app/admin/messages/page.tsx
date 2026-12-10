import Link from "next/link";
import { card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { AdminShell, Empty, badge, timeAgo } from "../shell";

type Row = { id: string; name: string; email: string; plan: string | null; message: string; read_at: string | null; created_at: string };

export default async function Messages({ searchParams }: PageProps<"/admin/messages">) {
  const admin = await requireAdmin();
  const archived = (await searchParams).archived === "1";
  const rows = await (await db()).query<Row>(
    `select id, name, email, plan, message, read_at, created_at from inquiries
     where archived_at is ${archived ? "not null" : "null"} order by created_at desc limit 200`,
  );
  return (
    <AdminShell
      title={archived ? "Archived messages" : "Messages"}
      email={admin.email}
      actions={
        <Link href={archived ? "/admin/messages" : "/admin/messages?archived=1"} className="text-sm text-brand hover:underline">
          {archived ? "Back to inbox" : "Archived"}
        </Link>
      }
    >
      {rows.length === 0 ? (
        <Empty>{archived ? "Nothing archived." : "No messages yet. They arrive here from the contact form."}</Empty>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/messages/${r.id}`} className={`${card} block hover:ring-brand`}>
                <div className="flex items-center justify-between gap-3">
                  <span className={r.read_at ? "" : "font-bold"}>{r.name}</span>
                  <span className="text-sm whitespace-nowrap text-muted">{timeAgo(r.created_at)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-muted">{r.message}</p>
                <div className="mt-2 flex gap-2">
                  {!r.read_at && <span className={badge("amber")}>New</span>}
                  {r.plan && <span className={badge("grey")}>{r.plan}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminShell>
  );
}
