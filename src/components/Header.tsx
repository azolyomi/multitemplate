import Link from "next/link";
import { site } from "@/content/site";

export function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-ink/10 bg-paper/90 backdrop-blur">
      <nav className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
        <Link href="/" className="text-lg font-bold">
          {site.name}
        </Link>
        <div className="flex items-center gap-5 text-sm font-medium">
          <Link href="/#pricing" className="hover:text-brand">Pricing</Link>
          <Link href="/#about" className="hover:text-brand">About</Link>
          <Link href="/contact" className="rounded-lg bg-brand px-3.5 py-2 text-white hover:bg-brand-dark">Contact</Link>
        </div>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 border-t border-ink/10 py-10 text-center text-sm text-muted">
      © {site.name}
      {site.location ? ` · ${site.location}` : ""}
    </footer>
  );
}
