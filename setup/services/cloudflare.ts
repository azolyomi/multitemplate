import { makeApi, type Api } from "../lib/http";
import type { Cloudflare, Service } from "../lib/types";

const PERMS = [
  { key: "zone", type: "edit" },
  { key: "dns", type: "edit" },
  { key: "workers_r2", type: "edit" },
  { key: "account_api_tokens", type: "edit" },
  { key: "account_settings", type: "read" },
];
export const CLOUDFLARE_TOKEN_LINK =
  "https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=" +
  encodeURIComponent(JSON.stringify(PERMS)) +
  "&name=" +
  encodeURIComponent("project setup");

type CfList<T> = { result: T[]; result_info?: { total_pages?: number } };

// Cloudflare: account + DNS zone lookup that R2, Resend and Netlify build on.
export const cloudflare: Service = {
  id: "cloudflare",
  title: "Cloudflare (DNS)",
  order: 10,
  inputs: [
    {
      key: "CLOUDFLARE_API_TOKEN",
      help: "Account API token. Lets setup manage DNS, R2 buckets and R2 keys.",
      link: CLOUDFLARE_TOKEN_LINK,
      how: "Open the link (permissions are pre-filled: Zone Edit, DNS Edit, R2 Edit, Account API Tokens Edit, Account Settings Read) > Continue to summary > Create Token > copy.",
    },
    { key: "CLOUDFLARE_ACCOUNT_ID", help: "Only if the token can see more than one account.", optional: true },
  ],
  enabled: (ctx) => Boolean(ctx.input("CLOUDFLARE_API_TOKEN")) || "no CLOUDFLARE_API_TOKEN",
  plan: (ctx) => [ctx.project.domain ? `find or add the ${ctx.project.domain} zone` : "account lookup (no DOMAIN, so no DNS)"],
  async run(ctx) {
    const api = makeApi("Cloudflare", process.env.CLOUDFLARE_API_BASE ?? "https://api.cloudflare.com/client/v4", {
      Authorization: `Bearer ${ctx.input("CLOUDFLARE_API_TOKEN")}`,
    });
    const accounts = (await api<CfList<{ id: string; name: string }>>("GET", "/accounts?per_page=50")).result;
    const wanted = ctx.input("CLOUDFLARE_ACCOUNT_ID");
    const account = wanted ? accounts.find((a) => a.id === wanted) : accounts[0];
    if (!account) throw new Error(wanted ? `The token can't see account ${wanted}.` : "The token can't see any account.");
    if (!wanted && accounts.length > 1) ctx.warn(`Token sees ${accounts.length} accounts; using "${account.name}". Set CLOUDFLARE_ACCOUNT_ID to pick another.`);
    ctx.ok(`account "${account.name}"`);

    const cf: Cloudflare = { api, accountId: account.id, upsertDns: async () => { throw new Error("No Cloudflare zone for DOMAIN."); } };
    ctx.shared.cloudflare = cf;

    const domain = ctx.project.domain;
    if (!domain) return;
    let zone = (await api<CfList<{ id: string; name: string; status: string; name_servers: string[] }>>("GET", `/zones?name=${domain}&account.id=${account.id}`)).result[0];
    if (!zone) {
      zone = (await api<{ result: typeof zone }>("POST", "/zones", { name: domain, account: { id: account.id }, type: "full" })).result;
      ctx.ok(`added ${domain} to Cloudflare`);
    }
    if (zone.status !== "active") {
      ctx.todo({
        title: `Point ${domain} at Cloudflare`,
        steps: [
          `At the registrar where you bought ${domain}, replace its nameservers with:`,
          ...(zone.name_servers ?? []).map((ns) => `    ${ns}`),
          "Cloudflare emails you when it's active (minutes to a few hours). DNS records are already in place and start working then.",
        ],
        links: [`https://dash.cloudflare.com/${account.id}/${domain}`],
      });
    } else ctx.ok(`zone ${domain} is active`);
    cf.zone = { id: zone.id, name: zone.name, status: zone.status };
    cf.upsertDns = (r) => upsertDns(api, zone.id, domain, r);
  },
};

const fqdn = (name: string, domain: string) => (name === "@" || name === domain ? domain : name.endsWith(`.${domain}`) ? name : `${name}.${domain}`);

async function upsertDns(
  api: Api,
  zoneId: string,
  domain: string,
  r: { type: string; name: string; content: string; priority?: number; proxied?: boolean; ttl?: number },
): Promise<"created" | "updated" | "same"> {
  const name = fqdn(r.name, domain);
  const want = { type: r.type, name, content: r.content, ttl: r.ttl ?? 1, proxied: r.proxied ?? false, ...(r.priority !== undefined ? { priority: r.priority } : {}) };
  type Rec = { id: string; type: string; name: string; content: string; priority?: number; proxied?: boolean };
  // A CNAME can't share a name with other records; anything else is matched by type + name.
  const existing = (await api<CfList<Rec>>("GET", `/zones/${zoneId}/dns_records?name=${encodeURIComponent(name)}&per_page=100`)).result;
  const clash = r.type === "CNAME" ? existing.filter((e) => ["A", "AAAA", "CNAME"].includes(e.type)) : existing.filter((e) => e.type === r.type);
  const sameAs = (e: Rec) => e.type === r.type && e.content.replace(/\.$/, "").replace(/^"|"$/g, "") === r.content.replace(/^"|"$/g, "") && (r.priority === undefined || e.priority === r.priority);
  if (clash.length === 1 && sameAs(clash[0]) && Boolean(clash[0].proxied) === want.proxied) return "same";
  if (clash.length === 1 && clash[0].type === r.type) {
    await api("PUT", `/zones/${zoneId}/dns_records/${clash[0].id}`, want);
    return "updated";
  }
  for (const e of clash) {
    console.log(`    replacing ${e.type} ${e.name} → ${e.content}`);
    await api("DELETE", `/zones/${zoneId}/dns_records/${e.id}`);
  }
  await api("POST", `/zones/${zoneId}/dns_records`, want);
  return clash.length ? "updated" : "created";
}
