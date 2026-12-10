import { card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { removeAdminEmail } from "../actions";
import { AdminShell, formatDate } from "../shell";
import { AddPerson } from "./AddPerson";

export default async function People() {
  const admin = await requireAdmin();
  const rows = await (await db()).query<{ email: string; added_by: string | null; created_at: string }>(
    `select email, added_by, created_at from admin_emails order by created_at, email`,
  );
  return (
    <AdminShell title="Who can sign in" email={admin.email}>
      <AddPerson />
      <ul className="mt-6 space-y-2">
        {rows.map((r) => {
          const fixed = r.email === admin.email || config.adminEmails.includes(r.email);
          return (
            <li key={r.email} className={`${card} flex items-center justify-between gap-3`}>
              <div>
                <p className="font-semibold">{r.email}</p>
                <p className="text-xs text-muted">
                  {r.added_by === "ADMIN_EMAILS" ? "From ADMIN_EMAILS" : r.added_by ? `Added by ${r.added_by}` : ""} · {formatDate(r.created_at)}
                </p>
              </div>
              {!fixed && (
                <form action={removeAdminEmail.bind(null, r.email)}>
                  <button className="text-sm text-red-700 hover:underline">Remove</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}
