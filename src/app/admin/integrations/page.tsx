import { card } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { config, demoMode, features } from "@/lib/config";
import { stripeMode } from "@/lib/stripe";
import { AdminShell, badge } from "../shell";

const ROWS: { key: keyof typeof features; name: string; what: string }[] = [
  { key: "database", name: "Database", what: "Messages, bills, files and people are saved (Supabase or any Postgres)." },
  { key: "googleSignIn", name: "Google sign-in", what: "Admins sign in with Google." },
  { key: "email", name: "Email (Resend)", what: "Contact-form alerts, order alerts and email sign-in links." },
  { key: "files", name: "File storage (Cloudflare R2)", what: "Upload files and show images on the site." },
  { key: "payments", name: "Payments (Stripe)", what: "Buy now checkout and emailed bills." },
  { key: "paymentWebhook", name: "Stripe webhook", what: "Bills and purchases update by themselves when paid." },
];

export default async function Integrations() {
  const admin = await requireAdmin();
  return (
    <AdminShell title="Integrations" email={admin.email}>
      <p className="mb-6 text-muted">
        Each one turns on when its keys are in <code>.env</code> and <code>npm run setup</code> has run. Nothing here is secret: it only shows on or off.
      </p>
      <ul className="space-y-3">
        {ROWS.map((r) => (
          <li key={r.key} className={`${card} flex items-center justify-between gap-4`}>
            <div>
              <p className="font-semibold">{r.name}</p>
              <p className="text-sm text-muted">{r.what}</p>
            </div>
            <span className={badge(features[r.key] ? "green" : "grey")}>
              {features[r.key] ? (r.key === "payments" ? `On (${stripeMode()})` : "On") : "Off"}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-muted">
        Site address: {config.siteUrl ?? "not set"} · Deploy: {config.deployContext}
        {demoMode ? " · demo mode" : ""}
      </p>
    </AdminShell>
  );
}
