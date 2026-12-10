import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { config, demoMode } from "./config";

/** The one way the app talks to the database: plain SQL with $1, $2... parameters. */
export type Db = { query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]> };

type Holder = { db?: Promise<Db> };
const h: Holder = ((globalThis as unknown as { __appDb?: Holder }).__appDb ??= {});

export function db(): Promise<Db> {
  return (h.db ??= connect().catch((e) => {
    h.db = undefined;
    throw e;
  }));
}

export const dbAvailable = () => Boolean(config.dbUrl) || demoMode;

export const readSchema = () => readFile(path.join(process.cwd(), "supabase/schema.sql"), "utf8");

async function connect(): Promise<Db> {
  if (config.dbUrl) {
    const { default: postgres } = await import("postgres");
    // Supabase's pooler (port 6543) runs in transaction mode, which needs prepare: false.
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(config.dbUrl);
    const sql = postgres(config.dbUrl, { max: 3, idle_timeout: 20, prepare: false, ssl: local ? false : "require" });
    const real: Db = { query: (text, params = []) => sql.unsafe(text, params as never[]) as never };
    await ensureSchema(real);
    return real;
  }
  if (!demoMode) throw new Error("The database is not set up yet (DATABASE_URL is missing). Run `npm run setup`.");
  const { demoDb } = await import("./demo-db");
  return demoDb();
}

/** Applies supabase/schema.sql when it changed since the last start, then adds ADMIN_EMAILS. */
async function ensureSchema(d: Db) {
  const schema = await readSchema();
  const hash = createHash("sha256").update(schema).digest("hex").slice(0, 16);
  try {
    const [row] = await d.query<{ value: string }>(`select value #>> '{}' as value from settings where key = 'schema_hash'`);
    if (row?.value !== hash) throw new Error("schema changed");
  } catch {
    await d.query(schema);
    await d.query(
      `insert into settings (key, value) values ('schema_hash', to_jsonb($1::text))
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [hash],
    );
  }
  for (const email of config.adminEmails) {
    await d.query(`insert into admin_emails (email, added_by) values ($1, 'ADMIN_EMAILS') on conflict do nothing`, [email]);
  }
}
