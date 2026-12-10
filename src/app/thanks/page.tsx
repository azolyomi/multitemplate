import Link from "next/link";
import { Footer, Header } from "@/components/Header";
import { btnPrimary } from "@/components/ui";

export const metadata = { title: "Thank you", robots: { index: false } };

export default function Thanks() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-xl px-5 py-24 text-center">
        <h1 className="text-4xl font-bold">Thank you!</h1>
        <p className="mt-4 text-lg text-muted">Your payment went through. A receipt is on its way to your email, and we&apos;ll be in touch shortly.</p>
        <Link href="/" className={`${btnPrimary} mt-8`}>Back to the home page</Link>
      </main>
      <Footer />
    </>
  );
}
