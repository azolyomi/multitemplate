import type { Metadata } from "next";
import { Suspense } from "react";
import { site } from "@/content/site";

export const metadata: Metadata = { title: `Admin · ${site.name}`, robots: { index: false, follow: false } };

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="min-h-screen bg-paper">
      <Suspense fallback={<p className="p-10 text-center text-muted">Loading…</p>}>{children}</Suspense>
    </div>
  );
}
