import Link from "next/link";
import { Footer, Header } from "@/components/Header";
import { btnPrimary, btnSecondary, card } from "@/components/ui";
import { site, type Plan } from "@/content/site";
import { features } from "@/lib/config";
import { getGallery } from "@/lib/data/public";

export default async function Home() {
  const gallery = await getGallery();
  return (
    <>
      <Header />
      <main>
        <section className="mx-auto max-w-5xl px-5 pt-20 pb-16 text-center sm:pt-28">
          <h1 className="text-4xl font-extrabold tracking-tight whitespace-pre-line sm:text-6xl">{site.hero.title}</h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-muted">{site.hero.body}</p>
          <div className="mt-8 flex justify-center gap-3">
            <a href="#pricing" className={btnPrimary}>{site.hero.cta}</a>
            <Link href="/contact" className={btnSecondary}>Contact</Link>
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-5xl scroll-mt-20 px-5 py-12">
          <h2 className="text-center text-3xl font-bold">Pricing</h2>
          <ul className="mt-10 grid gap-5 md:grid-cols-3">
            {site.plans.map((p) => (
              <PlanCard key={p.id} plan={p} canBuy={features.payments} />
            ))}
          </ul>
        </section>

        {gallery.length > 0 && (
          <section className="mx-auto max-w-5xl px-5 py-12">
            <h2 className="text-center text-3xl font-bold">Work</h2>
            <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {gallery.map((g) => (
                <li key={g.id} className="aspect-square overflow-hidden rounded-xl bg-ink/5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.url} alt={g.name} loading="lazy" className="h-full w-full object-cover" />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section id="about" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-12 text-center">
          <h2 className="text-3xl font-bold">{site.about.title}</h2>
          <p className="mt-4 text-lg whitespace-pre-line text-muted">{site.about.body}</p>
        </section>
      </main>
      <Footer />
    </>
  );
}

function PlanCard({ plan: p, canBuy }: { plan: Plan; canBuy: boolean }) {
  return (
    <li className={`${card} flex flex-col ${p.highlight ? "ring-2! ring-brand!" : ""}`}>
      <h3 className="text-lg font-bold">{p.name}</h3>
      <p className="mt-1 text-sm text-muted">{p.description}</p>
      <p className="mt-4 text-4xl font-extrabold">
        {p.from && <span className="mr-1 text-base font-medium text-muted">from</span>}${p.price.toLocaleString("en-US")}
      </p>
      {p.unit && <p className="text-sm text-muted">{p.unit}</p>}
      <ul className="mt-5 flex-1 space-y-2 text-sm">
        {p.features.map((f) => (
          <li key={f} className="flex gap-2">
            <span className="text-brand" aria-hidden="true">✓</span>
            {f}
          </li>
        ))}
      </ul>
      {p.checkout && canBuy ? (
        <form action="/api/checkout" method="post" className="mt-6">
          <input type="hidden" name="plan" value={p.id} />
          <button className={`${p.highlight ? btnPrimary : btnSecondary} w-full`}>Buy now</button>
        </form>
      ) : (
        <Link href={`/contact?plan=${p.id}`} className={`${p.highlight ? btnPrimary : btnSecondary} mt-6 w-full`}>
          Get in touch
        </Link>
      )}
    </li>
  );
}
