import { card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { features } from "@/lib/config";
import { db } from "@/lib/db";
import { deleteFile, setPublic } from "../actions";
import { AdminShell, Empty, formatDate } from "../shell";
import { Uploader } from "./Uploader";

type F = { id: string; url: string; name: string; content_type: string; size_bytes: string; public: boolean; created_at: string };

export default async function Files() {
  const admin = await requireAdmin();
  const files = await (await db()).query<F>(`select * from files order by created_at desc limit 300`);
  return (
    <AdminShell title="Files" email={admin.email}>
      {features.files ? <Uploader /> : <Empty>Uploads turn on once Cloudflare R2 is connected (CLOUDFLARE_API_TOKEN, then npm run setup).</Empty>}
      <p className="mt-4 text-sm text-muted">Images marked &quot;On site&quot; show in the Work section of the home page.</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {files.map((f) => (
          <li key={f.id} className={`${card} flex flex-col gap-3`}>
            {f.content_type.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.url} alt={f.name} className="aspect-video w-full rounded-lg bg-ink/5 object-cover" />
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-lg bg-ink/5 text-sm text-muted">{f.content_type}</div>
            )}
            <a href={f.url} target="_blank" rel="noopener" className="truncate text-sm font-semibold hover:underline">{f.name}</a>
            <p className="text-xs text-muted">{(Number(f.size_bytes) / 1e6).toFixed(1)} MB · {formatDate(f.created_at)}</p>
            <div className="flex gap-4 text-sm">
              {f.content_type.startsWith("image/") && (
                <form action={setPublic.bind(null, f.id, !f.public)}>
                  <button className="text-brand hover:underline">{f.public ? "✓ On site (hide)" : "Show on site"}</button>
                </form>
              )}
              <form action={deleteFile.bind(null, f.id)}><button className="text-red-700 hover:underline">Remove</button></form>
            </div>
          </li>
        ))}
      </ul>
    </AdminShell>
  );
}
