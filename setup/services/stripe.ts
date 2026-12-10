import { WEBHOOK_EVENTS } from "../../src/lib/stripe-events";
import { makeApi } from "../lib/http";
import type { Service } from "../lib/types";

type S = { endpointId?: string; secret?: string; url?: string };
type Endpoint = { id: string; url: string; secret?: string; metadata?: Record<string, string> };

// Stripe: checks the key, then creates the webhook endpoint for <site>/api/stripe/webhook and
// stores its signing secret. Account activation (identity, bank) is the one part only you can do.
export const stripe: Service = {
  id: "stripe",
  title: "Stripe (payments)",
  order: 50,
  inputs: [
    {
      key: "STRIPE_SECRET_KEY",
      help: "Secret key. Start with the test key (sk_test_…); swap in the live key when you launch and run setup again.",
      link: "https://dashboard.stripe.com/test/apikeys",
      how: "Open the link > Secret key > Reveal > copy. (Live: https://dashboard.stripe.com/apikeys)",
    },
  ],
  outputs: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
  enabled: (ctx) => Boolean(ctx.input("STRIPE_SECRET_KEY")) || "no STRIPE_SECRET_KEY",
  plan: (ctx) => [`check key; webhook → ${ctx.project.siteUrl ?? "<site>"}/api/stripe/webhook`],
  async run(ctx) {
    const key = ctx.input("STRIPE_SECRET_KEY")!;
    const live = /^(sk|rk)_live_/.test(key);
    const api = makeApi("Stripe", process.env.STRIPE_API_BASE ?? "https://api.stripe.com", { Authorization: `Bearer ${key}` });
    const s = ctx.state<S>(`stripe-${live ? "live" : "test"}`);

    const acct = await api<{ id: string; charges_enabled: boolean; details_submitted: boolean; settings?: { dashboard?: { display_name?: string } } }>("GET", "/v1/account");
    ctx.ok(`${live ? "LIVE" : "test"} mode, account ${acct.settings?.dashboard?.display_name || acct.id}`);
    if (!acct.charges_enabled) {
      ctx.todo({
        title: "Activate your Stripe account (needed for live payments only)",
        steps: [
          "Open the link and finish: business details, your identity, and the bank account for payouts (about 10 minutes).",
          "Test mode works without this.",
        ],
        links: ["https://dashboard.stripe.com/account/onboarding"],
        blocking: live,
      });
    }
    ctx.app.set("STRIPE_SECRET_KEY", key, { secret: true });

    const site = ctx.project.siteUrl;
    if (!site) {
      ctx.warn("No public site address yet (no DOMAIN and no Netlify), so no webhook. Payments still work; statuses update when the admin opens Invoices.");
      return;
    }
    const url = `${site}/api/stripe/webhook`;
    const events = [...WEBHOOK_EVENTS];
    const all = (await api<{ data: Endpoint[] }>("GET", "/v1/webhook_endpoints?limit=100")).data;
    const ours = all.filter((e) => e.metadata?.project === ctx.project.slug || e.url === url);
    let keep = ours.find((e) => e.id === s.endpointId && e.url === url && s.secret);
    for (const e of ours) {
      if (e !== keep) {
        await api("DELETE", `/v1/webhook_endpoints/${e.id}`);
        ctx.log(`removed old webhook ${e.url}`);
      }
    }
    if (keep) {
      await api("POST", `/v1/webhook_endpoints/${keep.id}`, { enabled_events: events }, { form: true });
      ctx.ok(`webhook ${url} up to date`);
    } else {
      keep = await api<Endpoint>(
        "POST",
        "/v1/webhook_endpoints",
        { url, enabled_events: events, description: `${ctx.project.name} (setup script)`, metadata: { project: ctx.project.slug } },
        { form: true },
      );
      s.endpointId = keep.id;
      s.secret = keep.secret;
      s.url = url;
      ctx.saveState();
      ctx.ok(`created webhook ${url}`);
    }
    ctx.app.set("STRIPE_WEBHOOK_SECRET", s.secret!, { secret: true });
  },
};
