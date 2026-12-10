import Link from "next/link";
import type { ReactNode } from "react";
import { btnSecondary, card } from "@/components/ui";
import { site } from "@/content/site";
import { demoMode } from "@/lib/config";
import { signOut } from "./actions";

const NAV = [
  ["/admin", "Overview"],
  ["/admin/messages", "Messages"],
  ["/admin/invoices", "Invoices"],
  ["/admin/files", "Files"],
  ["/admin/people", "People"],
  ["/admin/integrations", "Integrations"],
] as const;

export function AdminShell({ title, email, children, actions }: { title: string; email: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <>
      <header className="border-b border-ink/10 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <Link href="/admin" className="font-bold">{site.name} <span className="font-normal text-muted">admin</span></Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted sm:inline">{email}</span>
            <a href="/" target="_blank" rel="noopener" className="text-brand hover:underline">View site</a>
            <form action={signOut}>
              <button className="text-muted hover:text-ink">Sign out</button>
            </form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2 text-sm font-medium">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-3 py-1.5 whitespace-nowrap text-muted hover:bg-ink/5 hover:text-ink">
              {label}
            </Link>
          ))}
        </nav>
      </header>
      {demoMode && (
        <p className="bg-amber-200 px-4 py-2 text-center text-sm font-semibold">
          Demo mode: sample data in memory. Nothing is kept. Run <code>npm run setup</code> to connect real services.
        </p>
      )}
      <main className="mx-auto max-w-5xl px-5 pt-8 pb-24">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold">{title}</h1>
          {actions}
        </div>
        {children}
      </main>
    </>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className={`${card} text-center text-muted`}>{children}</p>;
}

export const backLink = (href: string, label: string) => (
  <Link href={href} className={btnSecondary}>← {label}</Link>
);

export function formatDate(d: string | Date | null | undefined) {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function timeAgo(d: string | Date) {
  const mins = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return days < 14 ? `${days} d ago` : formatDate(d);
}

export const badge = (tone: "green" | "amber" | "grey" | "red") =>
  `inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
    { green: "bg-emerald-100 text-emerald-800", amber: "bg-amber-100 text-amber-800", grey: "bg-ink/10 text-muted", red: "bg-red-100 text-red-800" }[tone]
  }`;
