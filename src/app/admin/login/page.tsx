import Link from "next/link";
import { redirect } from "next/navigation";
import { card, btnPrimary, btnSecondary } from "@/components/ui";
import { site } from "@/content/site";
import { getAdmin } from "@/lib/auth";
import { demoMode, emailSignIn, features, realMode } from "@/lib/config";
import { EmailLinkForm } from "./EmailLinkForm";

const ERRORS: Record<string, string> = {
  google: "Google sign-in didn't finish. Please try again.",
  link: "That sign-in link has expired or was already used. Ask for a new one below.",
};

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  const { error, email } = await searchParams;
  if ((realMode || demoMode) && (await getAdmin())) redirect("/admin");

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5 py-12">
      <h1 className="text-center text-3xl font-bold">{site.name}</h1>
      <p className="mt-2 text-center text-muted">Admin sign-in</p>
      <div className={`${card} mt-8 space-y-4`}>
        {error === "not-allowed" ? (
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-amber-900" role="alert">
            {typeof email === "string" ? `${email} isn't` : "That account isn't"} on the list of people who can sign in. Ask an admin to add you.
          </p>
        ) : typeof error === "string" && ERRORS[error] ? (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-red-800" role="alert">{ERRORS[error]}</p>
        ) : null}

        {realMode && features.googleSignIn && (
          <a href="/admin/auth/google" className={`${btnPrimary} w-full`}>
            <GoogleG /> Sign in with Google
          </a>
        )}
        {realMode && features.googleSignIn && emailSignIn && <p className="text-center text-xs text-muted uppercase">or</p>}
        {realMode && emailSignIn && <EmailLinkForm />}

        {demoMode && (
          <>
            <a href="/admin/auth/demo" className={`${btnPrimary} w-full`}>Try the demo</a>
            <p className="text-sm text-muted">
              Demo mode uses sample data in memory. Real sign-in turns on once a database and Google or Resend are connected
              (<code>npm run setup</code>).
            </p>
          </>
        )}
        {!realMode && !demoMode && <p className="text-muted">Sign-in isn&apos;t set up yet. Run <code>npm run setup</code>.</p>}
      </div>
      <Link href="/" className={`${btnSecondary} mt-6`}>Back to the site</Link>
    </main>
  );
}

function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="h-6 w-6 rounded-full bg-white p-0.5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
