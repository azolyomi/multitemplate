import type { Metadata } from "next";
import { Suspense } from "react";
import { Footer, Header } from "@/components/Header";
import { site } from "@/content/site";
import { ContactForm } from "./ContactForm";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage({ searchParams }: PageProps<"/contact">) {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-2xl px-5 py-16">
        <h1 className="text-4xl font-bold">{site.contact.title}</h1>
        <p className="mt-3 text-lg text-muted">{site.contact.body}</p>
        <div className="mt-8">
          <Suspense>
            <Form searchParams={searchParams} />
          </Suspense>
        </div>
      </main>
      <Footer />
    </>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/contact">, "searchParams">) {
  const { plan } = await searchParams;
  return <ContactForm plans={site.plans.map(({ id, name }) => ({ id, name }))} plan={typeof plan === "string" ? plan : undefined} />;
}
