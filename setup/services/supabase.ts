import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ApiError, makeApi, waitFor, type Api } from "../lib/http";
import type { Ctx, Service } from "../lib/types";

type S = { ref?: string; dbPassword?: string; region?: string };
type Project = { id?: string; ref?: string; name: string; status: string; region: string };

// Supabase: a Postgres database for the app. Creates the project, waits for it, applies
// supabase/schema.sql, adds the admins, and builds DATABASE_URL for the transaction pooler.
export const supabase: Service = {
  id: "supabase",
  title: "Supabase (database)",
  order: 20,
  inputs: [
    {
      key: "SUPABASE_ACCESS_TOKEN",
      help: "Personal access token for the Supabase Management API.",
      link: "https://supabase.com/dashboard/account/tokens",
      how: "Open the link > Generate new token > name it > copy.",
    },
    { key: "SUPABASE_ORG", help: "Organization slug, only if you have more than one.", optional: true },
    { key: "SUPABASE_REGION", help: "Where the database lives. Default us-west-1 (N. California).", optional: true },
  ],
  outputs: ["DATABASE_URL"],
  enabled: (ctx) => (ctx.app.provided("DATABASE_URL") ? "DATABASE_URL given in .env" : Boolean(ctx.input("SUPABASE_ACCESS_TOKEN")) || "no SUPABASE_ACCESS_TOKEN"),
  plan: (ctx) => [`project "${ctx.project.slug}" in ${ctx.input("SUPABASE_REGION") ?? "us-west-1"}, apply schema, add admins`],
  async run(ctx) {
    const api = makeApi("Supabase", process.env.SUPABASE_API_BASE ?? "https://api.supabase.com", {
      Authorization: `Bearer ${ctx.input("SUPABASE_ACCESS_TOKEN")}`,
    });
    const s = ctx.state<S>("supabase");
    const region = ctx.input("SUPABASE_REGION") ?? "us-west-1";

    let project = s.ref ? await api<Project | null>("GET", `/v1/projects/${s.ref}`, undefined, { allow: [404] }) : null;
    if (!project) {
      const all = await api<Project[]>("GET", "/v1/projects");
      project = all.find((p) => p.name === ctx.project.slug) ?? null;
      if (project) s.dbPassword = undefined; // found by name, so our saved password (if any) isn't for it
    }
    if (!project) project = await create(ctx, api, s, region);
    const ref = (project.ref ?? project.id)!;
    s.ref = ref;
    s.region = project.region;
    ctx.saveState();

    if (project.status !== "ACTIVE_HEALTHY") {
      if (/PAUSED|INACTIVE/.test(project.status)) {
        ctx.log("project is paused; restoring it");
        await api("POST", `/v1/projects/${ref}/restore`, {});
      }
      ctx.log("waiting for the database to come up (new projects take 1-3 minutes)…");
      await waitFor("the Supabase project", async () => (await api<Project>("GET", `/v1/projects/${ref}`)).status === "ACTIVE_HEALTHY", 600_000);
    }
    ctx.ok(`project ${ref} is up`);

    if (!s.dbPassword) {
      // The password is only known at creation. If it was lost, set a new one (nothing else uses it).
      s.dbPassword = password();
      await api("PATCH", `/v1/projects/${ref}/database/password`, { password: s.dbPassword });
      ctx.saveState();
      ctx.ok("set a new database password");
    }

    const schema = readFileSync(path.join(ctx.project.root, "supabase/schema.sql"), "utf8");
    await api("POST", `/v1/projects/${ref}/database/query`, { query: schema });
    if (ctx.project.adminEmails.length) {
      const values = ctx.project.adminEmails.map((e) => `('${e.replace(/'/g, "''")}', 'setup')`).join(", ");
      await api("POST", `/v1/projects/${ref}/database/query`, {
        query: `insert into admin_emails (email, added_by) values ${values} on conflict do nothing`,
      });
    }
    ctx.ok("schema applied and admins added");

    ctx.app.set("DATABASE_URL", await poolerUrl(api, ref, s.dbPassword!, s.region ?? region), { secret: true });
  },
};

async function create(ctx: Ctx, api: Api, s: S, region: string): Promise<Project> {
  const orgs = await api<{ id: string; slug?: string; name: string }[]>("GET", "/v1/organizations");
  const wanted = ctx.input("SUPABASE_ORG");
  const org = wanted ? orgs.find((o) => o.slug === wanted || o.id === wanted || o.name === wanted) : orgs[0];
  if (!org) {
    throw new Error(wanted ? `No Supabase organization "${wanted}".` : "This Supabase account has no organization. Create one at https://supabase.com/dashboard/new.");
  }
  s.dbPassword = password();
  ctx.saveState(); // keep the password even if the create call times out
  const body = { name: ctx.project.slug, organization_slug: org.slug ?? org.id, db_pass: s.dbPassword };
  try {
    let p: Project;
    try {
      p = await api<Project>("POST", "/v1/projects", { ...body, region_selection: { type: "specific", code: region } });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 400 && /region/i.test(e.message))) throw e;
      p = await api<Project>("POST", "/v1/projects", { ...body, region });
    }
    ctx.ok(`created Supabase project "${ctx.project.slug}"`);
    return p;
  } catch (e) {
    if (e instanceof ApiError && /limit|maximum|free projects/i.test(e.message)) {
      throw new Error(`${e.message}\n    The free plan allows 2 active projects per organization. Pause or delete one at https://supabase.com/dashboard/projects.`);
    }
    throw e;
  }
}

async function poolerUrl(api: Api, ref: string, pw: string, region: string) {
  type Pooler = { connection_string?: string; db_host?: string; db_port?: number; db_user?: string; db_name?: string; pool_mode?: string; database_type?: string };
  try {
    const res = await api<Pooler | Pooler[]>("GET", `/v1/projects/${ref}/config/database/pooler`);
    const list = Array.isArray(res) ? res : [res];
    const p = list.find((x) => x.database_type === "PRIMARY") ?? list[0];
    if (p?.db_host) {
      // Port 6543 = transaction mode, which suits serverless functions (many short connections).
      return `postgresql://${p.db_user ?? `postgres.${ref}`}:${pw}@${p.db_host}:6543/${p.db_name ?? "postgres"}`;
    }
  } catch {
    /* fall through to the usual pattern */
  }
  return `postgresql://postgres.${ref}:${pw}@aws-0-${region}.pooler.supabase.com:6543/postgres`;
}

// Letters and digits only, so it never needs escaping in a URL.
const password = () => randomBytes(24).toString("base64url").replace(/[-_]/g, "x");
