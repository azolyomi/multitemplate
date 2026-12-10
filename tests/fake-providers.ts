// Pretend versions of the provider APIs the setup script calls, so the whole script can run
// end to end (twice, to prove it's idempotent) without real accounts.
import { createServer, type IncomingMessage, type Server } from "node:http";

export type Call = { method: string; path: string; body: unknown };

export function fakeProviders() {
  const calls: Call[] = [];
  const db = {
    zones: [{ id: "zone1", name: "acme.com", status: "active", name_servers: ["a.ns.cloudflare.com", "b.ns.cloudflare.com"] }],
    dns: [] as { id: string; type: string; name: string; content: string; priority?: number; proxied?: boolean }[],
    buckets: new Set<string>(),
    customDomains: [] as { domain: string }[],
    cfTokens: [] as { id: string; name: string }[],
    supaProjects: [] as { ref: string; name: string; status: string; region: string; polls: number }[],
    queries: [] as string[],
    sites: [] as { id: string; name: string; url: string; ssl_url: string; custom_domain: string | null; build_settings: { repo_url?: string } | null }[],
    env: new Map<string, unknown>(),
    builds: 0,
    ghKeys: 0,
    ghHooks: [] as { config: { url: string } }[],
    resendDomains: [] as { id: string; name: string; status: string }[],
    resendKeys: [] as { id: string; name: string }[],
    hooks: [] as { id: string; url: string; secret: string; metadata: Record<string, string> }[],
  };
  let n = 0;
  const id = (p: string) => `${p}${++n}`;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- request bodies are whatever the script sent
  const routes: [string, RegExp, (m: RegExpMatchArray, body: any, url: URL) => unknown][] = [
    // Cloudflare
    ["GET", /^\/cf\/accounts$/, () => ({ result: [{ id: "acct1", name: "Acme" }] })],
    ["GET", /^\/cf\/zones$/, (_m, _b, u) => ({ result: db.zones.filter((z) => z.name === u.searchParams.get("name")) })],
    ["GET", /^\/cf\/zones\/(\w+)\/dns_records$/, (_m, _b, u) => ({
      result: db.dns.filter((r) => r.name === u.searchParams.get("name") && (!u.searchParams.get("type") || r.type === u.searchParams.get("type"))),
    })],
    ["POST", /^\/cf\/zones\/(\w+)\/dns_records$/, (_m, b) => (db.dns.push({ id: id("dns"), ...b }), { result: {} })],
    ["PUT", /^\/cf\/zones\/(\w+)\/dns_records\/(\w+)$/, (m, b) => (Object.assign(db.dns.find((r) => r.id === m[2])!, b), { result: {} })],
    ["DELETE", /^\/cf\/zones\/(\w+)\/dns_records\/(\w+)$/, (m) => ((db.dns = db.dns.filter((r) => r.id !== m[2])), { result: {} })],
    ["POST", /^\/cf\/accounts\/acct1\/r2\/buckets$/, (_m, b) => {
      if (db.buckets.has(b.name)) throw [409, { errors: [{ code: 10004, message: "The bucket you tried to create already exists" }] }];
      db.buckets.add(b.name);
      return { result: {} };
    }],
    ["GET", /^\/cf\/accounts\/acct1\/r2\/buckets\/[\w-]+\/domains\/custom$/, () => ({ result: { domains: db.customDomains } })],
    ["POST", /^\/cf\/accounts\/acct1\/r2\/buckets\/[\w-]+\/domains\/custom$/, (_m, b) => (db.customDomains.push({ domain: b.domain }), { result: {} })],
    ["PUT", /^\/cf\/accounts\/acct1\/r2\/buckets\/[\w-]+\/cors$/, () => ({ result: {} })],
    ["GET", /^\/cf\/accounts\/acct1\/tokens\/permission_groups$/, () => ({ result: [{ id: "pg1", name: "Workers R2 Storage Bucket Item Write" }] })],
    ["GET", /^\/cf\/accounts\/acct1\/tokens$/, () => ({ result: db.cfTokens })],
    ["POST", /^\/cf\/accounts\/acct1\/tokens$/, (_m, b) => {
      const t = { id: id("tok"), name: b.name };
      db.cfTokens.push(t);
      return { result: { ...t, value: "secret-token-value" } };
    }],
    ["DELETE", /^\/cf\/accounts\/acct1\/tokens\/(\w+)$/, (m) => ((db.cfTokens = db.cfTokens.filter((t) => t.id !== m[1])), { result: {} })],
    // Supabase
    ["GET", /^\/supa\/v1\/organizations$/, () => [{ id: "org1", slug: "acme-org", name: "Acme" }]],
    ["GET", /^\/supa\/v1\/projects$/, () => db.supaProjects],
    ["POST", /^\/supa\/v1\/projects$/, (_m, b) => {
      if (!b.db_pass || !b.organization_slug) throw [400, { message: "bad body" }];
      const p = { ref: "abcdefghijklmnop", name: b.name, status: "COMING_UP", region: b.region_selection?.code ?? "us-west-1", polls: 0 };
      db.supaProjects.push(p);
      return p;
    }],
    ["GET", /^\/supa\/v1\/projects\/(\w+)$/, (m) => {
      const p = db.supaProjects.find((x) => x.ref === m[1]);
      if (!p) throw [404, { message: "not found" }];
      if (++p.polls > 2) p.status = "ACTIVE_HEALTHY";
      return p;
    }],
    ["POST", /^\/supa\/v1\/projects\/(\w+)\/database\/query$/, (_m, b) => (db.queries.push(b.query), [])],
    ["PATCH", /^\/supa\/v1\/projects\/(\w+)\/database\/password$/, () => ({ message: "ok" })],
    ["GET", /^\/supa\/v1\/projects\/(\w+)\/config\/database\/pooler$/, (m) => [
      { database_type: "PRIMARY", db_host: "aws-1-us-west-1.pooler.supabase.com", db_port: 6543, db_user: `postgres.${m[1]}`, db_name: "postgres", pool_mode: "transaction" },
    ]],
    // Netlify
    ["GET", /^\/netlify\/accounts$/, () => [{ id: "nacct", slug: "acme-team", name: "Acme" }]],
    ["GET", /^\/netlify\/sites$/, (_m, _b, u) => db.sites.filter((s) => s.name.includes(u.searchParams.get("name") ?? ""))],
    ["POST", /^\/netlify\/acme-team\/sites$/, (_m, b) => {
      const s = { id: id("site"), name: b.name, url: `http://${b.name}.netlify.app`, ssl_url: `https://${b.name}.netlify.app`, custom_domain: null, build_settings: null };
      db.sites.push(s);
      return s;
    }],
    ["GET", /^\/netlify\/sites\/(\w+)$/, (m) => db.sites.find((s) => s.id === m[1]) ?? (() => { throw [404, {}]; })()],
    ["PATCH", /^\/netlify\/sites\/(\w+)$/, (m, b) => {
      const s = db.sites.find((x) => x.id === m[1])!;
      if (b.custom_domain) s.custom_domain = b.custom_domain;
      if (b.repo) s.build_settings = { repo_url: `https://github.com/${b.repo.repo_path}` };
      return s;
    }],
    ["POST", /^\/netlify\/sites\/(\w+)\/ssl$/, () => ({})],
    ["POST", /^\/netlify\/deploy_keys$/, () => ({ id: "dk1", public_key: "ssh-rsa AAA" })],
    ["GET", /^\/netlify\/accounts\/nacct\/env$/, () => [...db.env.keys()].map((key) => ({ key }))],
    ["POST", /^\/netlify\/accounts\/nacct\/env$/, (_m, b) => {
      for (const v of b) {
        if (db.env.has(v.key)) throw [422, { message: "exists" }];
        if (v.is_secret && v.values.some((x: { context: string }) => x.context === "all")) throw [422, { message: "secret with all" }];
        db.env.set(v.key, v);
      }
      return b;
    }],
    ["DELETE", /^\/netlify\/accounts\/nacct\/env\/(\w+)$/, (m) => (db.env.delete(m[1]), {})],
    ["POST", /^\/netlify\/sites\/(\w+)\/builds$/, () => (db.builds++, {})],
    // GitHub
    ["GET", /^\/github\/repos\/acme\/site$/, () => ({ default_branch: "main", private: true })],
    ["POST", /^\/github\/repos\/acme\/site\/keys$/, () => (db.ghKeys++, {})],
    ["GET", /^\/github\/repos\/acme\/site\/hooks$/, () => db.ghHooks],
    ["POST", /^\/github\/repos\/acme\/site\/hooks$/, (_m, b) => (db.ghHooks.push(b), {})],
    // Resend
    ["GET", /^\/resend\/domains$/, () => ({ data: db.resendDomains })],
    ["POST", /^\/resend\/domains$/, (_m, b) => {
      const d = { id: id("dom"), name: b.name, status: "not_started" };
      db.resendDomains.push(d);
      return d;
    }],
    ["GET", /^\/resend\/domains\/(\w+)$/, (m) => ({
      ...db.resendDomains.find((d) => d.id === m[1]),
      records: [
        { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10 },
        { record: "SPF", name: "send", type: "TXT", value: "v=spf1 include:amazonses.com ~all" },
        { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=MIGf..." },
      ],
    })],
    ["POST", /^\/resend\/domains\/(\w+)\/verify$/, (m) => ((db.resendDomains.find((d) => d.id === m[1])!.status = "verified"), {})],
    ["GET", /^\/resend\/api-keys$/, () => ({ data: db.resendKeys })],
    ["POST", /^\/resend\/api-keys$/, (_m, b) => {
      if (b.permission !== "sending_access") throw [400, {}];
      const k = { id: id("key"), name: b.name };
      db.resendKeys.push(k);
      return { id: k.id, token: `re_send_${k.id}` };
    }],
    ["DELETE", /^\/resend\/api-keys\/(\w+)$/, (m) => ((db.resendKeys = db.resendKeys.filter((k) => k.id !== m[1])), {})],
    // Stripe (form-encoded)
    ["GET", /^\/stripe\/v1\/account$/, () => ({ id: "acct_1", charges_enabled: false, details_submitted: false })],
    ["GET", /^\/stripe\/v1\/webhook_endpoints$/, () => ({ data: db.hooks })],
    ["POST", /^\/stripe\/v1\/webhook_endpoints$/, (_m, b) => {
      const h = { id: id("we_"), url: b.url, secret: `whsec_${n}`, metadata: { project: b["metadata[project]"] } };
      if (!b["enabled_events[0]"]) throw [400, { error: { message: "no events" } }];
      db.hooks.push(h);
      return h;
    }],
    ["POST", /^\/stripe\/v1\/webhook_endpoints\/(\w+)$/, (m) => db.hooks.find((h) => h.id === m[1])],
    ["DELETE", /^\/stripe\/v1\/webhook_endpoints\/(\w+)$/, (m) => ((db.hooks = db.hooks.filter((h) => h.id !== m[1])), {})],
    // Google token endpoint
    ["POST", /^\/google\/token$/, (_m, b) => {
      throw [400, { error: b.client_secret === "good-secret" ? "invalid_grant" : "invalid_client" }];
    }],
  ];

  const read = (req: IncomingMessage) =>
    new Promise<unknown>((resolve) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        if (!raw) return resolve(undefined);
        if (req.headers["content-type"]?.includes("form")) return resolve(Object.fromEntries(new URLSearchParams(raw)));
        resolve(JSON.parse(raw));
      });
    });

  const server: Server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x");
    const body = await read(req);
    calls.push({ method: req.method!, path: url.pathname, body });
    const route = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
    let status = 200;
    let out: unknown;
    if (!route) [status, out] = [404, { message: `fake: no route ${req.method} ${url.pathname}` }];
    else {
      try {
        out = route[2](url.pathname.match(route[1])!, body, url);
      } catch (e) {
        if (Array.isArray(e)) [status, out] = e as [number, unknown];
        else [status, out] = [500, { message: String(e) }];
      }
    }
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(out ?? {}));
  });

  return {
    calls,
    db,
    start: () => new Promise<string>((r) => server.listen(0, () => r(`http://127.0.0.1:${(server.address() as { port: number }).port}`))),
    stop: () => new Promise<void>((r) => server.close(() => r())),
  };
}
