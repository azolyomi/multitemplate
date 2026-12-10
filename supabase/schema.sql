-- The app's whole database. It works on any Postgres (Supabase by default).
-- The app applies this file by itself on first connect whenever it changes, and `npm run setup`
-- applies it too, so nobody pastes SQL by hand. Every statement must be safe to run again:
-- use "if not exists", "add column if not exists", "on conflict do nothing".
--
-- The app talks to the database from the server only (DATABASE_URL), so every table has
-- row-level security on with no policies. That keeps Supabase's public REST API closed.

create extension if not exists pgcrypto;

-- People who can sign in to /admin. ADMIN_EMAILS are added on every start; the admin can add more.
create table if not exists admin_emails (
  email text primary key check (email = lower(email)),
  added_by text,
  created_at timestamptz not null default now()
);

-- One-time sign-in links sent by email (only a hash is stored).
create table if not exists login_links (
  token_hash text primary key,
  email text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

-- Contact form messages.
create table if not exists inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  plan text,
  message text not null,
  read_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

-- Bills sent through Stripe (or recorded by hand).
create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid references inquiries(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  description text not null,
  amount_cents int not null check (amount_cents > 0),
  currency text not null default 'usd',
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  method text,
  stripe_customer_id text,
  stripe_invoice_id text unique,
  hosted_url text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- Purchases made through Stripe Checkout ("Buy now" on a plan).
create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  stripe_session_id text unique not null,
  plan text,
  customer_name text,
  customer_email text,
  amount_cents int not null,
  currency text not null default 'usd',
  created_at timestamptz not null default now()
);

-- Files uploaded to Cloudflare R2. `public` ones show in the site's gallery.
create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  r2_key text not null unique,
  url text not null,
  name text not null,
  content_type text not null,
  size_bytes bigint not null default 0,
  public boolean not null default false,
  created_at timestamptz not null default now()
);

-- Small key/value settings.
create table if not exists settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

alter table admin_emails enable row level security;
alter table login_links enable row level security;
alter table inquiries enable row level security;
alter table invoices enable row level security;
alter table orders enable row level security;
alter table files enable row level security;
alter table settings enable row level security;
