import type { Ctx, Service } from "../lib/types";

// Google sign-in for /admin. Google has no public API for creating a "Web application" OAuth
// client or its consent screen, so this is the one integration with manual clicks: about two
// minutes, done once per project. Setup prints the exact values to paste, then checks the keys.
export const google: Service = {
  id: "google",
  title: "Google sign-in",
  order: 60,
  inputs: [
    {
      key: "GOOGLE_CLIENT_ID",
      help: "OAuth client ID (…apps.googleusercontent.com). Optional: without it, admins sign in with an emailed link.",
      link: "https://console.cloud.google.com/auth/clients/create",
      how: "Run `npm run setup` once without it: it prints the exact click-by-click steps and the URIs to paste.",
      optional: true,
    },
    { key: "GOOGLE_CLIENT_SECRET", help: "The client secret shown next to the ID.", optional: true },
    { key: "GOOGLE_CLOUD_PROJECT", help: "Your Google Cloud project ID, to make the printed links open the right project.", optional: true },
  ],
  outputs: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  enabled: (ctx) =>
    ctx.input("GOOGLE_CLIENT_ID") || ctx.input("GOOGLE_CLOUD_PROJECT") || ctx.input("GOOGLE") === "on"
      ? true
      : "no GOOGLE_CLIENT_ID (admins use email links; set GOOGLE=on for setup steps)",
  plan: (ctx) => (ctx.input("GOOGLE_CLIENT_ID") ? ["check the client ID and secret with Google"] : ["print the 2-minute console steps"]),
  async run(ctx) {
    const id = ctx.input("GOOGLE_CLIENT_ID");
    const secret = ctx.input("GOOGLE_CLIENT_SECRET");
    const uris = redirectUris(ctx);
    if (!id || !secret) {
      instructions(ctx, uris);
      return;
    }
    if (!/\.apps\.googleusercontent\.com$/.test(id)) throw new Error("GOOGLE_CLIENT_ID should end in .apps.googleusercontent.com");

    // Trading a made-up code tells us whether the ID + secret pair is right without signing anyone in:
    // a good pair gets "invalid_grant", a bad one "invalid_client".
    const res = await fetch(process.env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code: "setup-check", client_id: id, client_secret: secret, redirect_uri: uris[0], grant_type: "authorization_code" }),
    });
    const err = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    if (err === "invalid_client" || err === "unauthorized_client") throw new Error("Google rejected GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET. Copy both again from the console.");
    ctx.ok("client ID and secret accepted by Google");
    ctx.log(`make sure the client lists these redirect URIs:\n${uris.map((u) => `      ${u}`).join("\n")}`);

    ctx.app.set("GOOGLE_CLIENT_ID", id);
    ctx.app.set("GOOGLE_CLIENT_SECRET", secret, { secret: true });
  },
};

function redirectUris(ctx: Ctx) {
  const origins = new Set<string>();
  if (ctx.project.siteUrl) origins.add(ctx.project.siteUrl);
  if (ctx.project.domain) origins.add(`https://www.${ctx.project.domain}`);
  if (ctx.shared.netlifyUrl) origins.add(ctx.shared.netlifyUrl as string);
  origins.add("http://localhost:3000");
  return [...origins].map((o) => `${o}/admin/auth/callback`);
}

function instructions(ctx: Ctx, uris: string[]) {
  const p = ctx.input("GOOGLE_CLOUD_PROJECT");
  const q = p ? `?project=${encodeURIComponent(p)}` : "";
  const origins = [...new Set(uris.map((u) => new URL(u).origin))];
  ctx.todo({
    title: "Create the Google sign-in client (about 2 minutes, once per project)",
    steps: [
      p ? `Project: ${p}` : `1. Create a project: open link 1 > name it "${ctx.project.slug}" > Create. Put its ID in .env as GOOGLE_CLOUD_PROJECT (optional; it makes the links below open that project).`,
      `2. Open link 2 (Branding) > Get started > App name "${ctx.project.name}", support email = yours > Next > Audience: External > Next > contact email > Agree > Create.`,
      "3. Open link 3 (Audience) > Publish app > Confirm. (Only the basic email scope is used, so Google needs no review.)",
      "4. Open link 4 (Create client) > Application type: Web application > Name: web.",
      "   Authorized JavaScript origins:",
      ...origins.map((o) => `      ${o}`),
      "   Authorized redirect URIs:",
      ...uris.map((u) => `      ${u}`),
      "   > Create.",
      "5. Copy the Client ID and Client secret into .env as GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then run `npm run setup` again.",
    ],
    links: [
      "https://console.cloud.google.com/projectcreate",
      `https://console.cloud.google.com/auth/branding${q}`,
      `https://console.cloud.google.com/auth/audience${q}`,
      `https://console.cloud.google.com/auth/clients/create${q}`,
    ],
  });
}
