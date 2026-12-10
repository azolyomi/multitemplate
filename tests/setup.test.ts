import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fakeProviders } from "./fake-providers";

const ROOT = path.resolve(import.meta.dirname, "..");
const fake = fakeProviders();
let base = "";
const dir = mkdtempSync(path.join(tmpdir(), "setup-test-"));

before(async () => {
  base = await fake.start();
  writeFileSync(
    path.join(dir, ".env"),
    [
      "PROJECT_NAME=acme",
      "DOMAIN=acme.com",
      "ADMIN_EMAILS=owner@acme.com",
      "GITHUB_REPO=acme/site",
      "GITHUB_TOKEN=gh-fake",
      "CLOUDFLARE_API_TOKEN=cf-fake",
      "SUPABASE_ACCESS_TOKEN=sb-fake",
      "NETLIFY_AUTH_TOKEN=nf-fake",
      "RESEND_API_KEY=re_full_fake",
      "STRIPE_SECRET_KEY=sk_test_fake",
      "GOOGLE_CLIENT_ID=123-abc.apps.googleusercontent.com",
      "GOOGLE_CLIENT_SECRET=good-secret",
    ].join("\n"),
  );
});
after(() => fake.stop());

// Async on purpose: the fake APIs live in this process, so a blocking spawn would deadlock.
async function runSetup(...extra: string[]) {
  const child = spawn(process.execPath, ["--import", import.meta.resolve("tsx"), path.join(ROOT, "setup/index.ts"), ...extra], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "test",
      NO_COLOR: "1",
      SETUP_POLL_MS: "10",
      CLOUDFLARE_API_BASE: `${base}/cf`,
      SUPABASE_API_BASE: `${base}/supa`,
      NETLIFY_API_BASE: `${base}/netlify`,
      GITHUB_API_BASE: `${base}/github`,
      RESEND_API_BASE: `${base}/resend`,
      STRIPE_API_BASE: `${base}/stripe`,
      GOOGLE_TOKEN_URL: `${base}/google/token`,
    },
  });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (d) => (stdout += d));
  child.stderr.on("data", (d) => (stderr += d));
  const status = await new Promise<number | null>((r) => child.on("close", r));
  if (status !== 0) console.log(stdout, stderr);
  return { status, stdout };
}

const count = (method: string, re: RegExp) => fake.calls.filter((c) => c.method === method && re.test(c.path)).length;

test("first run provisions everything", async () => {
  const r = await runSetup();
  assert.equal(r.status, 0);
  const { db } = fake;
  assert.ok(db.buckets.has("acme-files"));
  assert.deepEqual(db.customDomains, [{ domain: "files.acme.com" }]);
  assert.equal(db.supaProjects.length, 1);
  assert.ok(db.queries.some((q) => q.includes("create table if not exists admin_emails")));
  assert.ok(db.queries.some((q) => q.includes("owner@acme.com")));
  assert.equal(db.sites.length, 1);
  assert.equal(db.sites[0].custom_domain, "acme.com");
  assert.ok(db.sites[0].build_settings?.repo_url?.endsWith("acme/site"));
  assert.equal(db.ghHooks.length, 1);
  assert.equal(db.builds, 1);
  assert.equal(db.hooks.length, 1);
  assert.equal(db.hooks[0].url, "https://acme.com/api/stripe/webhook");
  assert.equal(db.resendKeys.length, 1);

  const names = db.dns.map((d) => `${d.type} ${d.name}`).sort();
  assert.deepEqual(names, [
    "CNAME acme.com", "CNAME www.acme.com", "MX send.acme.com", "TXT _dmarc.acme.com", "TXT resend._domainkey.acme.com", "TXT send.acme.com",
  ]);

  const env = db.env as Map<string, { is_secret?: boolean; values: { context: string; value: string }[] }>;
  for (const k of ["SITE_URL", "SESSION_SECRET", "ADMIN_EMAILS", "DATABASE_URL", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_PUBLIC_URL",
    "RESEND_API_KEY", "EMAIL_FROM", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) {
    assert.ok(env.has(k), `Netlify env has ${k}`);
  }
  assert.equal(env.get("SITE_URL")!.values[0].value, "https://acme.com");
  assert.equal(env.get("DATABASE_URL")!.is_secret, true);
  assert.match(env.get("DATABASE_URL")!.values[0].value, /^postgresql:\/\/postgres\.abcdefghijklmnop:[A-Za-z0-9]+@aws-1-us-west-1\.pooler\.supabase\.com:6543\/postgres$/);
  assert.equal(env.get("RESEND_API_KEY")!.values[0].value.startsWith("re_send_"), true, "app gets the send-only key");
  assert.equal(env.get("R2_PUBLIC_URL")!.values[0].value, "https://files.acme.com");

  const local = readFileSync(path.join(dir, ".env.local"), "utf8");
  assert.match(local, /SITE_URL=http:\/\/localhost:3000/);
  assert.match(local, /DATABASE_URL=postgresql:/);
  assert.match(r.stdout, /Activate your Stripe account/);
});

test("second run changes nothing and doesn't deploy", async () => {
  const before = fake.calls.length;
  const creates = () => [
    count("POST", /\/acme-team\/sites$/), count("POST", /\/supa\/v1\/projects$/), count("POST", /\/tokens$/), count("POST", /\/api-keys$/),
    count("POST", /\/webhook_endpoints$/), count("POST", /\/builds$/), count("POST", /\/env$/), count("POST", /\/dns_records$/), count("POST", /\/hooks$/),
  ];
  const was = creates();
  const r = await runSetup();
  assert.equal(r.status, 0);
  assert.ok(fake.calls.length > before);
  assert.deepEqual(creates(), was);
  assert.equal(fake.db.builds, 1);
  assert.match(r.stdout, /already up to date; no deploy needed/);
});

test("losing state recovers by rotating secrets, without duplicates", async () => {
  writeFileSync(path.join(dir, ".setup/state.json"), "{}");
  const r = await runSetup("--no-deploy");
  assert.equal(r.status, 0);
  const { db } = fake;
  assert.equal(db.sites.length, 1);
  assert.equal(db.supaProjects.length, 1);
  assert.equal(db.hooks.length, 1);
  assert.equal(db.resendKeys.length, 1);
  assert.equal(db.cfTokens.length, 1);
  assert.equal(db.builds, 1, "--no-deploy");
});

test("a wrong Google secret fails only the Google step", async () => {
  const envFile = path.join(dir, ".env");
  writeFileSync(envFile, readFileSync(envFile, "utf8").replace("good-secret", "bad-secret"));
  const r = await runSetup("--only=google");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Google rejected/);
  assert.match(r.stdout, /Google sign-in\s+Google rejected/);
});

test("plan mode calls nothing", async () => {
  const before = fake.calls.length;
  const r = await runSetup("--plan");
  assert.equal(r.status, 0);
  assert.equal(fake.calls.length, before);
});
