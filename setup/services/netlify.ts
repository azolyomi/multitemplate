import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { ApiError, makeApi, type Api } from "../lib/http";
import type { Ctx, Service } from "../lib/types";

type Site = {
  id: string;
  name: string;
  url: string;
  ssl_url?: string;
  custom_domain?: string | null;
  account_id?: string;
  account_slug?: string;
  build_settings?: { repo_url?: string; provider?: string } | null;
};
type S = { siteId?: string; accountId?: string; envHashes?: Record<string, string>; linked?: string };

// Netlify: creates the site, links the GitHub repo, adds the custom domain (DNS via Cloudflare),
// then at the end pushes every app env var and starts one production build if anything changed.
export const netlify: Service = {
  id: "netlify",
  title: "Netlify (hosting)",
  order: 15,
  inputs: [
    {
      key: "NETLIFY_AUTH_TOKEN",
      help: "Personal access token.",
      link: "https://app.netlify.com/user/applications#personal-access-tokens",
      how: "Open the link > New access token > any description > Expiration: No expiration (or long) > Generate > copy.",
    },
    { key: "NETLIFY_ACCOUNT", help: "Team slug, only if you have more than one team.", optional: true },
    { key: "GITHUB_REPO", help: "owner/name of this repo. Defaults to the git remote.", optional: true },
    {
      key: "GITHUB_TOKEN",
      help: "Lets setup connect the repo to Netlify (adds a read-only deploy key and a webhook). Defaults to `gh auth token`.",
      optional: true,
    },
  ],
  outputs: ["SITE_URL"],
  enabled: (ctx) => Boolean(ctx.input("NETLIFY_AUTH_TOKEN")) || "no NETLIFY_AUTH_TOKEN",
  plan: (ctx) => [
    `site "${ctx.project.slug}"${ctx.project.repo ? ` linked to github.com/${ctx.project.repo}` : ""}${ctx.project.domain ? `, domain ${ctx.project.domain}` : ""}`,
    "push env vars; one production build only if something changed",
  ],
  async run(ctx) {
    const api = netlifyApi(ctx);
    const s = ctx.state<S>("netlify");
    const accounts = await api<{ id: string; slug: string; name: string }[]>("GET", "/accounts");
    const wanted = ctx.input("NETLIFY_ACCOUNT");
    const account = wanted ? accounts.find((a) => a.slug === wanted || a.id === wanted) : accounts[0];
    if (!account) throw new Error(wanted ? `No Netlify team "${wanted}".` : "This Netlify token sees no team.");
    s.accountId = account.id;

    let site = s.siteId ? await api<Site | null>("GET", `/sites/${s.siteId}`, undefined, { allow: [404] }) : null;
    if (!site) {
      const found = await api<Site[]>("GET", `/sites?name=${encodeURIComponent(ctx.project.slug)}&filter=all&per_page=100`);
      site = found.find((x) => x.name === ctx.project.slug) ?? null;
    }
    if (!site) site = await createSite(ctx, api, account.slug);
    s.siteId = site.id;
    ctx.saveState();
    ctx.shared.netlifyUrl = site.ssl_url ?? site.url.replace(/^http:/, "https:");
    ctx.ok(`site ${site.name} (${ctx.shared.netlifyUrl})`);

    // Repo link: continuous deploys from main.
    const repo = ctx.project.repo;
    if (repo && !site.build_settings?.repo_url) await linkRepo(ctx, api, site, repo, s);
    else if (!repo) ctx.warn("No GitHub repo found (no GITHUB_REPO and no git remote), so Netlify won't build on push.");

    // Custom domain, with DNS at Cloudflare when available.
    const domain = ctx.project.domain;
    if (domain) {
      if (site.custom_domain !== domain) {
        await api("PATCH", `/sites/${site.id}`, { custom_domain: domain, domain_aliases: [`www.${domain}`] });
        ctx.ok(`custom domain ${domain} (+ www)`);
      }
      const cf = ctx.shared.cloudflare;
      const target = `${site.name}.netlify.app`;
      if (cf?.zone) {
        for (const name of ["@", "www"]) {
          const r = await cf.upsertDns({ type: "CNAME", name, content: target });
          if (r !== "same") ctx.ok(`DNS ${name === "@" ? domain : `www.${domain}`} → ${target} (${r})`);
        }
        await api("POST", `/sites/${site.id}/ssl`, {}, { allow: [400, 422] }); // succeeds once DNS resolves; Netlify also retries by itself
      } else {
        ctx.todo({
          title: `Point ${domain} at Netlify`,
          steps: [`At your DNS provider: CNAME www → ${target}, and apex ${domain} → ALIAS/ANAME ${target} (or A 75.2.60.5).`],
          links: [`https://app.netlify.com/projects/${site.name}/domain-management`],
        });
      }
    } else {
      ctx.project.siteUrl = ctx.shared.netlifyUrl as string;
    }
  },

  async finalize(ctx) {
    const api = netlifyApi(ctx);
    const s = ctx.state<S>("netlify");
    const site = s.siteId && s.accountId ? s : null;
    if (!site) return;
    const vars = ctx.app.all();
    const hashes = (s.envHashes ??= {});
    const existing = new Set(
      (await api<{ key: string }[]>("GET", `/accounts/${s.accountId}/env?site_id=${s.siteId}`)).map((v) => v.key),
    );
    const hash = (k: string, v: { value: string; secret: boolean }) => createHash("sha256").update(`${k}\0${v.secret}\0${v.value}`).digest("hex");
    let changed = 0;
    for (const [key, v] of Object.entries(vars)) {
      const h = hash(key, v);
      if (existing.has(key) && hashes[key] === h) continue;
      // Updating in place can 422, so delete and re-create.
      if (existing.has(key)) await api("DELETE", `/accounts/${s.accountId}/env/${key}?site_id=${s.siteId}`);
      await api("POST", `/accounts/${s.accountId}/env?site_id=${s.siteId}`, [
        v.secret
          ? // Secret values can't use context "all"; production only, so deploy previews run in demo mode.
            { key, is_secret: true, scopes: ["builds", "functions", "runtime"], values: [{ context: "production", value: v.value }] }
          : { key, values: [{ context: "all", value: v.value }] },
      ]);
      hashes[key] = h;
      changed++;
    }
    // Remove vars this script set before but no longer manages (a service was turned off).
    for (const key of Object.keys(hashes)) {
      if (vars[key]) continue;
      if (existing.has(key)) await api("DELETE", `/accounts/${s.accountId}/env/${key}?site_id=${s.siteId}`);
      delete hashes[key];
      changed++;
    }
    ctx.saveState();
    if (!changed) {
      ctx.ok("env vars already up to date; no deploy needed");
      return;
    }
    ctx.ok(`updated ${changed} env var${changed === 1 ? "" : "s"}`);
    if (!ctx.flags.deploy) {
      ctx.warn("--no-deploy: the live site picks up the new values at the next deploy.");
      return;
    }
    const linked = (await api<Site>("GET", `/sites/${s.siteId}`)).build_settings?.repo_url;
    if (!linked) {
      ctx.warn("The repo isn't linked yet, so there's nothing to build. Link it (see the to-do list) and Netlify builds by itself.");
      return;
    }
    await api("POST", `/sites/${s.siteId}/builds`, {});
    ctx.ok("started a production build (uses 15 of the free plan's 300 monthly credits)");
  },
};

function netlifyApi(ctx: Ctx): Api {
  return makeApi("Netlify", process.env.NETLIFY_API_BASE ?? "https://api.netlify.com/api/v1", {
    Authorization: `Bearer ${ctx.input("NETLIFY_AUTH_TOKEN")}`,
  });
}

async function createSite(ctx: Ctx, api: Api, accountSlug: string): Promise<Site> {
  // netlify.app names are global, so add a short suffix if the plain name is taken.
  for (const name of [ctx.project.slug, `${ctx.project.slug}-${randomBytes(2).toString("hex")}`]) {
    try {
      const site = await api<Site>("POST", `/${accountSlug}/sites`, { name });
      ctx.ok(`created Netlify site ${name}`);
      return site;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 422)) throw e;
    }
  }
  throw new Error(`Couldn't create a Netlify site named ${ctx.project.slug}. Set PROJECT_NAME to something more unique.`);
}

function githubToken(ctx: Ctx) {
  const t = ctx.input("GITHUB_TOKEN") ?? ctx.input("GH_TOKEN");
  if (t) return t;
  try {
    return execFileSync("gh", ["auth", "token"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Links the repo the way `netlify init` does without the Netlify GitHub App: a read-only deploy key
 * on the repo plus a GitHub webhook to Netlify. Needs a GitHub token with admin rights on the repo.
 */
async function linkRepo(ctx: Ctx, api: Api, site: Site, repo: string, s: S) {
  const manual = () =>
    ctx.todo({
      title: "Connect the GitHub repo to Netlify (one time)",
      steps: [
        "Open the link > Link repository > GitHub > authorize > pick " + repo + " > branch main > Deploy.",
        "Build settings come from netlify.toml, so leave them as they are.",
      ],
      links: [`https://app.netlify.com/projects/${site.name}/configuration/deploys`],
    });
  const token = githubToken(ctx);
  if (!token) return manual();
  const gh = makeApi("GitHub", process.env.GITHUB_API_BASE ?? "https://api.github.com", {
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
  });
  try {
    const info = await gh<{ default_branch: string; private: boolean }>("GET", `/repos/${repo}`);
    const key = await api<{ id: string; public_key: string }>("POST", "/deploy_keys", {});
    await gh("POST", `/repos/${repo}/keys`, { title: `Netlify (${site.name})`, key: key.public_key, read_only: true });
    await api("PATCH", `/sites/${site.id}`, {
      repo: {
        provider: "github",
        repo_path: repo,
        repo_branch: info.default_branch,
        allowed_branches: [info.default_branch],
        deploy_key_id: key.id,
        private: info.private,
        cmd: "npm run build",
        dir: ".next",
      },
    });
    const hooks = await gh<{ config: { url?: string } }[]>("GET", `/repos/${repo}/hooks`);
    if (!hooks.some((h) => h.config.url === "https://api.netlify.com/hooks/github")) {
      await gh("POST", `/repos/${repo}/hooks`, {
        name: "web",
        active: true,
        events: ["push", "pull_request", "delete"],
        config: { url: "https://api.netlify.com/hooks/github", content_type: "json" },
      });
    }
    s.linked = repo;
    ctx.ok(`linked github.com/${repo} (${info.default_branch}) to Netlify`);
  } catch (e) {
    ctx.warn(`Couldn't link the repo automatically: ${(e as Error).message}`);
    manual();
  }
}
