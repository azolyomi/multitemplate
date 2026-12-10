import { randomBytes } from "node:crypto";
import type { Service } from "../lib/types";

// Always runs: the project's identity and the secrets every deploy needs.
export const core: Service = {
  id: "core",
  title: "Project basics",
  order: 0,
  inputs: [
    { key: "PROJECT_NAME", help: "Short name, used for resource names (bucket, database, Netlify site). Defaults to the folder name.", optional: true },
    { key: "SITE_NAME", help: "Display name used in emails and the admin. Defaults to src/content/site.ts.", optional: true },
    { key: "DOMAIN", help: "Your domain, like example.com. Leave empty to use the free netlify.app address.", optional: true },
    { key: "ADMIN_EMAILS", help: "Comma-separated emails allowed into /admin. Defaults to your git email." },
    { key: "CONTACT_EMAIL_TO", help: "Where contact-form alerts go. Defaults to ADMIN_EMAILS.", optional: true },
  ],
  outputs: ["SITE_URL", "SESSION_SECRET", "ADMIN_EMAILS", "CONTACT_EMAIL_TO"],
  enabled: () => true,
  plan: (ctx) => [
    `project "${ctx.project.slug}"${ctx.project.domain ? ` on ${ctx.project.domain}` : ""}`,
    `admins: ${ctx.project.adminEmails.join(", ") || "(none: set ADMIN_EMAILS)"}`,
  ],
  async run(ctx) {
    const s = ctx.state<{ sessionSecret?: string }>("core");
    if (!ctx.app.provided("SESSION_SECRET")) {
      s.sessionSecret ??= randomBytes(32).toString("base64url");
      ctx.app.set("SESSION_SECRET", s.sessionSecret, { secret: true });
    }
    if (ctx.project.adminEmails.length) ctx.app.set("ADMIN_EMAILS", ctx.project.adminEmails.join(","));
    else ctx.warn("No ADMIN_EMAILS and no git email found: nobody can sign in to /admin until you set ADMIN_EMAILS.");
    const to = ctx.input("CONTACT_EMAIL_TO");
    if (to) ctx.app.set("CONTACT_EMAIL_TO", to);
  },
};
