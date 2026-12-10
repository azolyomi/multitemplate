import { makeApi, type Api } from "../lib/http";
import type { Ctx, Service } from "../lib/types";

type Rec = { record: string; name: string; type: string; value: string; priority?: number; ttl?: string; status?: string };
type Domain = { id: string; name: string; status: string; records?: Rec[] };
type S = { domainId?: string; sendKeyId?: string; sendKey?: string; sendKeyDomain?: string };

// Resend: adds DOMAIN, writes its DNS records to Cloudflare, asks Resend to verify, and makes a
// send-only API key for the app (so the full-access key never reaches the server).
export const resend: Service = {
  id: "resend",
  title: "Resend (email)",
  order: 40,
  inputs: [
    {
      key: "RESEND_API_KEY",
      help: "Full access API key (setup uses it to add the domain; the app gets its own send-only key).",
      link: "https://resend.com/api-keys",
      how: "Open the link > Create API key > Permission: Full access > Add > copy.",
    },
    { key: "EMAIL_FROM_ADDRESS", help: "Sender address. Default hello@DOMAIN.", optional: true },
  ],
  outputs: ["RESEND_API_KEY", "EMAIL_FROM"],
  enabled: (ctx) => Boolean(ctx.input("RESEND_API_KEY")) || "no RESEND_API_KEY",
  plan: (ctx) =>
    ctx.project.domain
      ? [`add ${ctx.project.domain}, DNS records ${ctx.shared.cloudflare || ctx.input("CLOUDFLARE_API_TOKEN") ? "via Cloudflare" : "(by hand)"}, verify, send-only key`]
      : ["no DOMAIN: sandbox sender (only delivers to your Resend account's own email)"],
  async run(ctx) {
    const api = makeApi("Resend", process.env.RESEND_API_BASE ?? "https://api.resend.com", { Authorization: `Bearer ${ctx.input("RESEND_API_KEY")}` });
    const s = ctx.state<S>("resend");
    const domain = ctx.project.domain;
    let from = `${ctx.project.name} <onboarding@resend.dev>`;
    let domainId: string | undefined;

    if (domain) {
      const list = (await api<{ data: Domain[] }>("GET", "/domains")).data;
      let d = list.find((x) => x.name === domain);
      if (!d) {
        d = await api<Domain>("POST", "/domains", { name: domain });
        ctx.ok(`added ${domain} to Resend`);
      }
      d = await api<Domain>("GET", `/domains/${d.id}`);
      domainId = d.id;
      s.domainId = d.id;
      if (d.status !== "verified") await addRecords(ctx, api, d);
      else ctx.ok(`${domain} is verified for sending`);
      from = `${ctx.project.name} <${ctx.input("EMAIL_FROM_ADDRESS") ?? `hello@${domain}`}>`;
    } else {
      ctx.warn("No DOMAIN: Resend's sandbox sender only delivers to the email on your Resend account.");
    }

    // A send-only key for the app. Resend shows a key once, so it's kept in state.
    if (!s.sendKey || s.sendKeyDomain !== (domainId ?? "")) {
      const name = `${ctx.project.slug} app`;
      const keys = (await api<{ data: { id: string; name: string }[] } | null>("GET", "/api-keys", undefined, { allow: [401, 403] }))?.data;
      if (!keys) {
        ctx.warn("RESEND_API_KEY can't manage keys (it's send-only?), so the app uses it as is.");
        ctx.app.set("RESEND_API_KEY", ctx.input("RESEND_API_KEY")!, { secret: true });
        ctx.app.set("EMAIL_FROM", from);
        return;
      }
      for (const k of keys.filter((k) => k.name === name)) await api("DELETE", `/api-keys/${k.id}`);
      const created = await api<{ id: string; token: string }>("POST", "/api-keys", {
        name,
        permission: "sending_access",
        ...(domainId ? { domain_id: domainId } : {}),
      });
      s.sendKeyId = created.id;
      s.sendKey = created.token;
      s.sendKeyDomain = domainId ?? "";
      ctx.ok("created a send-only key for the app");
    }
    ctx.saveState();
    ctx.app.set("RESEND_API_KEY", s.sendKey!, { secret: true });
    ctx.app.set("EMAIL_FROM", from);
  },
};

async function addRecords(ctx: Ctx, api: Api, d: Domain) {
  const recs = d.records ?? [];
  const cf = ctx.shared.cloudflare;
  if (cf?.zone) {
    for (const r of recs) {
      const res = await cf.upsertDns({ type: r.type, name: r.name, content: r.value, priority: r.priority });
      if (res !== "same") ctx.ok(`DNS ${r.type} ${r.name} (${res})`);
    }
    // A basic DMARC record helps deliverability; only added when there's none.
    const dmarc = await cf.api<{ result: unknown[] }>("GET", `/zones/${cf.zone.id}/dns_records?type=TXT&name=_dmarc.${d.name}`);
    if (!dmarc.result.length) await cf.upsertDns({ type: "TXT", name: "_dmarc", content: "v=DMARC1; p=none;" });
    await api("POST", `/domains/${d.id}/verify`, {});
    ctx.ok(`asked Resend to verify ${d.name}; it usually passes within a few minutes (run setup again to check)`);
  } else {
    ctx.todo({
      title: `Add Resend's DNS records for ${d.name}`,
      steps: [
        "At your DNS provider add:",
        ...recs.map((r) => `    ${r.type.padEnd(5)} ${r.name.padEnd(28)} ${r.priority !== undefined ? `${r.priority} ` : ""}${r.value}`),
        "Then press Verify on the Resend page (or run setup again).",
      ],
      links: [`https://resend.com/domains/${d.id}`],
    });
  }
}
