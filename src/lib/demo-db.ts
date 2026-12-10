import "server-only";
import type { Db } from "./db";
import { readSchema } from "./db";

// Demo mode: a throwaway Postgres in memory (PGlite) with the real schema and sample rows.
// Each server instance has its own copy, and it disappears when the instance stops.

export const DEMO_ADMIN = "demo@example.com";

export async function demoDb(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  const pg = await PGlite.create({ extensions: { pgcrypto } });
  await pg.exec(await readSchema());
  await pg.exec(`
    insert into admin_emails (email, added_by) values ('${DEMO_ADMIN}', 'demo');
    insert into inquiries (name, email, phone, plan, message, created_at) values
      ('Sample: Maria Lopez', 'maria@example.com', '(555) 010-0142', 'custom',
       'Hi! We need something bigger than the Standard plan for an event in June. Could you send a quote?', now() - interval '2 hours'),
      ('Sample: Tom Becker', 'tom@example.com', null, 'starter',
       'Quick question before I buy: is the Starter plan a one-time payment?', now() - interval '3 days');
    insert into invoices (customer_name, customer_email, description, amount_cents, status, method, paid_at, created_at) values
      ('Sample: Grace Kim', 'grace@example.com', 'Deposit for custom project', 25000, 'paid', 'card', now() - interval '5 days', now() - interval '9 days'),
      ('Sample: Library Gala', 'events@example.org', 'Event package', 120000, 'sent', 'stripe', null, now() - interval '1 day');
    insert into orders (stripe_session_id, plan, customer_name, customer_email, amount_cents, created_at) values
      ('cs_demo_1', 'standard', 'Sample: Sam Ortiz', 'sam@example.com', 19900, now() - interval '6 hours');
  `);
  return { query: async (text, params = []) => (await pg.query(text, params)).rows as never };
}
