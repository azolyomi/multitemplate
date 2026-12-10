# Services: what setup automates, and the few clicks it can't

Run `npm run setup -- --list` for every key. The token links below open the right page; the
Cloudflare one pre-fills the permissions.

## Cloudflare (DNS, and R2 below)

- **Key:** `CLOUDFLARE_API_TOKEN`, an account API token. [Create it with the permissions pre-filled](https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=%5B%7B%22key%22%3A%22zone%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22dns%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_r2%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_api_tokens%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&name=project%20setup):
  Zone Edit, DNS Edit, Workers R2 Storage Edit, Account API Tokens Edit, Account Settings Read.
  Pick the account > Continue to summary > Create Token.
- **Automated:** finds the zone for `DOMAIN` or adds it; every DNS record the other services need
  (Netlify CNAMEs, Resend SPF/DKIM/DMARC). A CNAME replaces an A/AAAA/CNAME at the same name and prints what it replaced.
- **Manual:** if the domain was just added, set the two nameservers it prints at your registrar. Buying a domain
  through Cloudflare Registrar skips this.

## Cloudflare R2 (file storage)

- **Key:** none extra (uses the Cloudflare token). `R2=off` skips it.
- **Automated:** bucket `<project>-files`; public address `files.DOMAIN` (or the free `r2.dev` one without a
  domain); CORS so the admin uploads straight from the browser; an API token limited to this one bucket, turned
  into S3 credentials (`id` and SHA-256 of the value, as Cloudflare documents).
- **Manual, once per Cloudflare account:** R2 has to be turned on in the dashboard (R2 > Purchase R2 Plan; the
  free tier costs $0 but Cloudflare asks for a card). Setup detects this and prints the link.

## Netlify (hosting)

- **Key:** `NETLIFY_AUTH_TOKEN` from [User settings > Applications > Personal access tokens](https://app.netlify.com/user/applications#personal-access-tokens).
- **Automated:** site named after `PROJECT_NAME` (adds a suffix if the name is taken), GitHub link the way
  `netlify init` does it (read-only deploy key + webhook, using `GITHUB_TOKEN` or `gh auth token`), custom
  domain + www, HTTPS, env vars, one production build when anything changed.
- **Env var rules learned the hard way:** secret values can't use the "all" context, so they're set for
  production only (deploy previews run in demo mode); updating a var in place can 422, so setup deletes and re-adds.
- **Manual:** only when no GitHub token is available: Site configuration > Build & deploy > Link repository.

## Supabase (database)

- **Key:** `SUPABASE_ACCESS_TOKEN` from [Account > Access tokens](https://supabase.com/dashboard/account/tokens).
  Optional `SUPABASE_REGION` (default `us-west-1`), `SUPABASE_ORG`.
- **Automated:** project, strong DB password, waits until healthy, applies `supabase/schema.sql`, adds admins,
  `DATABASE_URL` for the transaction pooler (port 6543, right for serverless). A paused project is restored.
- **Free plan:** 2 active projects per organization; setup says so if you hit it.
- **Bring your own Postgres:** put `DATABASE_URL` in `.env` and leave the Supabase token out.

## Resend (email)

- **Key:** `RESEND_API_KEY`, a **Full access** key from [API keys](https://resend.com/api-keys).
- **Automated:** adds `DOMAIN`, writes its DNS records to Cloudflare, starts verification, creates a
  **send-only** key restricted to that domain for the app. Sender: `hello@DOMAIN` (`EMAIL_FROM_ADDRESS` to change).
- **Without a domain:** the sandbox sender only delivers to your Resend account's own address.

## Stripe (payments)

- **Key:** `STRIPE_SECRET_KEY`. Start with [the test key](https://dashboard.stripe.com/test/apikeys); put the
  live key in when launching and run setup again (it keeps separate webhooks for test and live).
- **Automated:** checks the key; creates the webhook for `SITE_URL/api/stripe/webhook` with the events in
  `src/lib/stripe-events.ts` and stores its signing secret; removes this project's old webhooks if the address changed.
- **Manual (live only):** [activate the account](https://dashboard.stripe.com/account/onboarding): business
  details, identity, payout bank. Nobody can do this by API. Also worth a look once: Settings > Branding (logo
  and color on invoices and Checkout) and Settings > Customer emails (receipts).

## Google sign-in

Google has no public API to create a "Web application" OAuth client or its consent screen, so this is the
one integration that needs clicks. Admins can sign in by **email link** without it, so it's optional.

Set `GOOGLE=on` (or `GOOGLE_CLOUD_PROJECT=<id>`) and run setup: it prints these steps with your exact URIs.

1. [Create a project](https://console.cloud.google.com/projectcreate).
2. [Branding](https://console.cloud.google.com/auth/branding) > Get started: app name, support email, Audience **External**, contact email, agree.
3. [Audience](https://console.cloud.google.com/auth/audience) > **Publish app** (only basic email scopes, so no review).
4. [Create client](https://console.cloud.google.com/auth/clients/create) > Web application. Origins: your site,
   www, the netlify.app address, `http://localhost:3000`. Redirect URIs: the same with `/admin/auth/callback`.
5. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`, run setup again. It checks the pair with
   Google (a wrong secret fails clearly) and pushes both to Netlify.
