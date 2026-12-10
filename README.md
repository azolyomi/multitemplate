# multitemplate

A starter for a small paid service: a public site with pricing and **Buy now**, a contact form,
and an `/admin` dashboard for messages, invoices, files and who can sign in. One command connects
whichever services you have keys for.

**Stack:** Next.js 16 + Tailwind 4 on Netlify · Postgres on Supabase · Resend email ·
Cloudflare DNS + R2 files · Stripe Checkout and invoices · Google or email-link sign-in.

## New project in four steps

```bash
# 1. New repo from this template, cloned locally:
gh repo create my-service --template azolyomi/multitemplate --private --clone && cd my-service
npm install

# 2. Keys. Make fresh accounts if you like (each project on its own free tiers).
cp .env.example .env        # fill in only the services you want; each line links to the page with the key

# 3. Connect everything. Safe to run again any time.
npm run setup

# 4. Make it yours
#    src/content/site.ts   name, copy, plans and prices
#    src/app/globals.css   brand colors
```

Try it with no accounts at all: `npm run dev`, open http://localhost:3000/admin and press
**Try the demo** (sample data in memory).

## What `npm run setup` does

Each service runs only when its key is in `.env`; the rest are skipped cleanly. Re-running finds
what already exists and changes only what's different, so it doesn't spend Netlify build credits
when nothing changed.

| Service | Key in `.env` | Setup does by itself | Left for you |
|---|---|---|---|
| **Cloudflare** | `CLOUDFLARE_API_TOKEN` | Finds or adds the `DOMAIN` zone; writes every DNS record below | If the domain is new to Cloudflare: change nameservers at the registrar |
| **Netlify** | `NETLIFY_AUTH_TOKEN` | Creates the site, links the GitHub repo (deploy key + webhook via `gh`), adds the domain + www, HTTPS, pushes all env vars, one build only if something changed | Nothing (if `gh` isn't logged in: one "Link repository" click) |
| **Supabase** | `SUPABASE_ACCESS_TOKEN` | Creates the project, waits for it, applies `supabase/schema.sql`, adds admins, builds the pooled `DATABASE_URL` | Nothing |
| **R2** | (Cloudflare token) | Bucket, `files.DOMAIN` (or r2.dev) public address, upload CORS, an S3 key limited to that bucket | First time on a Cloudflare account: turn on R2 (free, needs a card) |
| **Resend** | `RESEND_API_KEY` | Adds the domain, writes SPF/DKIM/DMARC to Cloudflare, starts verification, makes a send-only key for the app | Nothing |
| **Stripe** | `STRIPE_SECRET_KEY` | Checks the key, creates the webhook for `/api/stripe/webhook`, stores its signing secret | For live payments: activate the account (identity + bank) |
| **Google sign-in** | `GOOGLE_CLIENT_ID` + `_SECRET` | Checks the pair with Google; prints the exact redirect URIs | Create the OAuth client in the console (about 2 minutes, printed step by step). Optional: without it, admins sign in by email link |

Everything a person has to do is collected at the end of the run as a numbered list with links.
See [docs/services.md](docs/services.md) for details, and [docs/adding-a-service.md](docs/adding-a-service.md)
to add a provider.

Flags: `--plan` (show what would happen, no API calls), `--only=stripe,resend`, `--skip=netlify`,
`--no-deploy`, `--open` (open the to-do links), `--list` (all keys), `--env-example` (regenerate `.env.example`).

## Where things live

- `.env`: your keys (never committed).
- `.setup/state.json`: ids and generated secrets (never committed). Lose it and setup rotates the secrets it can't read back.
- `.env.local`: the app's env vars for `npm run dev`, written by setup. It points at the real services; `npm run dev:demo` uses sample data instead.
- Netlify env: the same values. Secret ones are production-only, so deploy previews run in demo mode.

## The app

| Path | What |
|---|---|
| `/` | Hero, plans (**Buy now** → Stripe Checkout when `checkout: true`, otherwise → contact form), gallery of images marked "On site", about |
| `/contact` | Saves to the database and emails `CONTACT_EMAIL_TO` (default: the admins) |
| `/admin` | Overview, Messages, Invoices (Stripe-hosted bills by bank or card, or record a check/cash), Files (R2 uploads straight from the browser), People (allow-list), Integrations (what's on) |
| `/api/stripe/webhook` | Marks bills paid and records Checkout orders |
| `/api/health` | Which integrations this deploy sees (on/off only) |

Sign-in: Google (when its keys are set) and/or a one-time link by email (whenever Resend is set).
Only emails on the allow-list get in; `ADMIN_EMAILS` are always on it. The database schema is applied
automatically on first connect whenever `supabase/schema.sql` changes; keep every statement re-runnable.

Free-tier notes: Netlify's free plan has 300 credits a month and a production deploy costs 15, so
batch merges to `main`. A daily function pings the database so a free Supabase project never pauses.

## Develop

```bash
npm run dev        # real services from .env.local (or demo mode if there is none)
npm run dev:demo   # always sample data
npm test           # runs the setup script end to end against fake provider APIs
npm run lint && npm run typecheck && npm run build
```
