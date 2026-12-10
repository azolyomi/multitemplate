import { createHash } from "node:crypto";
import { ApiError } from "../lib/http";
import type { Service } from "../lib/types";

type S = { bucket?: string; tokenId?: string; secret?: string; publicUrl?: string };

// Cloudflare R2: a bucket, a public URL for it, browser-upload CORS, and S3 keys for the app.
export const r2: Service = {
  id: "r2",
  title: "Cloudflare R2 (file storage)",
  order: 30,
  inputs: [
    { key: "R2_BUCKET", help: "Bucket name. Defaults to <project>-files.", optional: true },
    { key: "R2", help: "Set to off to skip file storage even with a Cloudflare token.", optional: true },
  ],
  outputs: ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"],
  enabled: (ctx) =>
    ctx.input("R2") === "off" ? "R2=off" : ctx.app.provided("R2_ACCESS_KEY_ID") ? "R2 keys given in .env" : Boolean(ctx.input("CLOUDFLARE_API_TOKEN")) || "no CLOUDFLARE_API_TOKEN",
  plan: (ctx) => [`bucket ${bucketName(ctx.input("R2_BUCKET"), ctx.project.slug)}, public URL, CORS, scoped S3 key`],
  async run(ctx) {
    const cf = ctx.shared.cloudflare;
    if (!cf) throw new Error("needs the Cloudflare service");
    const s = ctx.state<S>("r2");
    const acct = cf.accountId;
    const bucket = bucketName(ctx.input("R2_BUCKET"), ctx.project.slug);

    // 1. Bucket
    try {
      await cf.api("POST", `/accounts/${acct}/r2/buckets`, { name: bucket });
      ctx.ok(`created bucket ${bucket}`);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "";
      if (e instanceof ApiError && (e.status === 409 || /already exists|10004/.test(msg))) ctx.ok(`bucket ${bucket} exists`);
      else if (/enable R2|10042|not entitled|purchase/i.test(msg)) {
        ctx.todo({
          title: "Turn on R2 in Cloudflare (once per account)",
          steps: ["Open the link > Purchase R2 Plan (the free tier is $0; Cloudflare asks for a card) > then run setup again."],
          links: [`https://dash.cloudflare.com/${acct}/r2/overview`],
          blocking: true,
        });
        return;
      } else throw e;
    }
    s.bucket = bucket;

    // 2. Public address: files.<domain> when the zone is on Cloudflare, else the free r2.dev address.
    let publicUrl: string;
    if (cf.zone) {
      const host = `files.${cf.zone.name}`;
      const doms = await cf.api<{ result: { domains: { domain: string }[] } }>("GET", `/accounts/${acct}/r2/buckets/${bucket}/domains/custom`);
      if (!doms.result.domains.some((d) => d.domain === host)) {
        await cf.api("POST", `/accounts/${acct}/r2/buckets/${bucket}/domains/custom`, { domain: host, zoneId: cf.zone.id, enabled: true, minTLS: "1.2" });
        ctx.ok(`connected ${host} to the bucket`);
      }
      publicUrl = `https://${host}`;
    } else {
      const m = await cf.api<{ result: { domain: string; enabled: boolean } }>("PUT", `/accounts/${acct}/r2/buckets/${bucket}/domains/managed`, { enabled: true });
      publicUrl = `https://${m.result.domain}`;
      ctx.ok(`public r2.dev address on (${publicUrl})`);
    }
    s.publicUrl = publicUrl;

    // 3. CORS so the admin can upload straight from the browser.
    const origins = ["http://localhost:3000", ...(ctx.project.siteUrl ? [ctx.project.siteUrl] : []), ...(ctx.project.domain ? [`https://www.${ctx.project.domain}`] : [])];
    const netlifyUrl = ctx.shared.netlifyUrl as string | undefined;
    if (netlifyUrl && !origins.includes(netlifyUrl)) origins.push(netlifyUrl);
    await cf.api("PUT", `/accounts/${acct}/r2/buckets/${bucket}/cors`, {
      rules: [{ allowed: { origins, methods: ["GET", "PUT", "HEAD"], headers: ["*"] }, exposeHeaders: ["ETag"], maxAgeSeconds: 3600 }],
    });

    // 4. S3 credentials limited to this bucket. Cloudflare shows a token's value once, so it is kept in state.
    if (!(s.tokenId && s.secret)) {
      const name = `${ctx.project.slug} app (R2 ${bucket})`;
      const { base, groups } = await tokenEndpoint(cf.api, acct);
      const group = groups.find((g) => g.name === "Workers R2 Storage Bucket Item Write");
      if (!group) throw new Error('Cloudflare permission group "Workers R2 Storage Bucket Item Write" not found.');
      const old = (await cf.api<{ result: { id: string; name: string }[] }>("GET", `${base}?per_page=100`)).result.filter((t) => t.name === name);
      for (const t of old) await cf.api("DELETE", `${base}/${t.id}`);
      const created = await cf.api<{ result: { id: string; value: string } }>("POST", base, {
        name,
        policies: [{ effect: "allow", permission_groups: [{ id: group.id }], resources: { [`com.cloudflare.edge.r2.bucket.${acct}_default_${bucket}`]: "*" } }],
      });
      s.tokenId = created.result.id;
      s.secret = createHash("sha256").update(created.result.value).digest("hex");
      ctx.ok("created an S3 key that can only touch this bucket");
    }
    ctx.saveState();

    ctx.app.set("R2_ACCOUNT_ID", acct);
    ctx.app.set("R2_BUCKET", bucket);
    ctx.app.set("R2_PUBLIC_URL", publicUrl);
    ctx.app.set("R2_ACCESS_KEY_ID", s.tokenId!);
    ctx.app.set("R2_SECRET_ACCESS_KEY", s.secret!, { secret: true });
  },
};

const bucketName = (given: string | undefined, slug: string) => (given || `${slug}-files`).toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 63);

/** Account-owned tokens when the setup token may create them, else user tokens. */
async function tokenEndpoint(api: import("../lib/http").Api, acct: string) {
  for (const base of [`/accounts/${acct}/tokens`, "/user/tokens"]) {
    const res = await api<{ result: { id: string; name: string }[] } | null>("GET", `${base}/permission_groups`, undefined, { allow: [401, 403] });
    if (res) return { base, groups: res.result };
  }
  throw new Error("The Cloudflare token can't create API tokens. Add the Account API Tokens: Edit permission (see the link in .env.example).");
}
