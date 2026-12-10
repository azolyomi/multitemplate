#!/usr/bin/env -S npx tsx
/**
 * One command to connect every service whose key is in .env:   npm run setup
 *
 *   --plan          show what would happen, without calling any API
 *   --only=a,b      run only these services (core always runs)
 *   --skip=a,b      skip these services
 *   --no-deploy     push env vars but don't start a Netlify build
 *   --open          open the links of any manual steps in your browser
 *   --list          list every service and the keys it reads
 *   --env-example   rewrite .env.example from the service list
 *
 * Safe to run again at any time: it finds what already exists and only changes what's different.
 * Ids and generated secrets are kept in .setup/state.json (gitignored). App env vars go to
 * .env.local (for `npm run dev`) and to the host (Netlify).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readDotenv, writeDotenv } from "./lib/dotenv";
import { bold, cyan, dim, green, red, yellow } from "./lib/log";
import type { AppVar, Ctx, Service, Todo } from "./lib/types";
import { PASSTHROUGH, SECRET_PASSTHROUGH, services } from "./services";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CWD = process.cwd();
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const listArg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1].split(",").filter(Boolean);

if (flag("help") || flag("h")) {
  console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*?/, "").replace(/^ \* ?/gm, ""));
  process.exit(0);
}
if (flag("list")) {
  for (const s of services) {
    console.log(`\n${bold(s.title)} ${dim(`(${s.id})`)}`);
    for (const i of s.inputs) console.log(`  ${i.key}${i.optional ? dim(" (optional)") : ""}  ${dim(i.help)}${i.link ? `\n    ${cyan(i.link)}` : ""}`);
    if (s.outputs?.length) console.log(dim(`  sets: ${s.outputs.join(", ")}`));
  }
  process.exit(0);
}
if (flag("env-example")) {
  writeFileSync(path.join(ROOT, ".env.example"), envExample());
  console.log("wrote .env.example");
  process.exit(0);
}

// ---------- inputs ----------

const fileEnv = readDotenv(path.join(CWD, ".env"));
const input = (k: string) => (process.env[k]?.trim() || fileEnv[k]?.trim() || undefined) as string | undefined;

if (!existsSync(path.join(CWD, ".env")) && !flag("plan")) {
  console.log(`${yellow("No .env yet.")} Copy the template and fill in the keys you want:\n\n  cp .env.example .env\n`);
  process.exit(1);
}

const statePath = path.join(CWD, ".setup/state.json");
const state: Record<string, Record<string, unknown>> = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
const saveState = () => {
  if (flag("plan")) return;
  mkdirSync(path.dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2), { mode: 0o600 });
};

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "app";
const git = (...a: string[]) => {
  try {
    return execFileSync("git", a, { cwd: CWD, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
const repoFromRemote = () => git("remote", "get-url", "origin").match(/github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/)?.[1];
const siteName = () => readFileSync(path.join(ROOT, "src/content/site.ts"), "utf8").match(/name:\s*"([^"]+)"/)?.[1];

const domain = input("DOMAIN")?.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase() || undefined;
const project: Ctx["project"] = {
  slug: slugify(input("PROJECT_NAME") ?? path.basename(CWD)),
  name: input("SITE_NAME") ?? siteName() ?? input("PROJECT_NAME") ?? path.basename(CWD),
  domain,
  adminEmails: (input("ADMIN_EMAILS") ?? git("config", "user.email"))
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)),
  repo: input("GITHUB_REPO") ?? repoFromRemote(),
  root: ROOT,
  siteUrl: domain ? `https://${domain}` : undefined,
};

// ---------- context ----------

const app: Record<string, AppVar> = {};
const provided = new Set<string>();
for (const k of PASSTHROUGH) {
  const v = input(k);
  if (v) {
    app[k] = { value: v, secret: SECRET_PASSTHROUGH.has(k), from: ".env" };
    provided.add(k);
  }
}

const todos: Todo[] = [];
let current = "core";
const ctx: Ctx = {
  input,
  app: {
    set(key, value, opts = {}) {
      if (provided.has(key)) return; // what you put in .env wins
      app[key] = { value, secret: Boolean(opts.secret), from: current };
    },
    get: (key) => app[key]?.value,
    provided: (key) => provided.has(key),
    all: () => ({ ...app }),
  },
  project,
  state: <T extends Record<string, unknown>>(id: string) => (state[id] ??= {}) as T,
  saveState,
  shared: {},
  log: (m) => console.log(`  ${dim("·")} ${m}`),
  ok: (m) => console.log(`  ${green("✓")} ${m}`),
  warn: (m) => console.log(`  ${yellow("!")} ${m}`),
  todo: (t) => todos.push({ ...t, service: current }),
  flags: { plan: flag("plan"), deploy: !flag("no-deploy"), open: flag("open") },
};

// ---------- run ----------

const only = listArg("only");
const skip = listArg("skip") ?? [];
type Status = { s: Service; status: "done" | "skipped" | "failed" | "planned" | "needs you"; note?: string };
const results: Status[] = [];
const active: Service[] = [];

console.log(bold(`\nSetting up "${project.slug}"${domain ? ` (${domain})` : ""}${ctx.flags.plan ? dim("  [plan only: no changes]") : ""}\n`));

for (const s of services) {
  const on = s.id === "core" || ((!only || only.includes(s.id)) && !skip.includes(s.id));
  const why = on ? s.enabled(ctx) : "not selected";
  if (why !== true) {
    results.push({ s, status: "skipped", note: typeof why === "string" ? why : "off" });
    continue;
  }
  active.push(s);
}

for (const s of active) {
  current = s.id;
  console.log(bold(s.title));
  if (ctx.flags.plan) {
    for (const line of s.plan?.(ctx) ?? ["(no plan text)"]) ctx.log(line);
    results.push({ s, status: "planned" });
    continue;
  }
  try {
    const before = todos.length;
    await s.run(ctx);
    const waiting = todos.slice(before).some((t) => t.blocking !== false);
    results.push({ s, status: waiting ? "needs you" : "done", note: waiting ? "see the to-do list below" : undefined });
  } catch (e) {
    console.log(`  ${red("✗")} ${(e as Error).message}`);
    results.push({ s, status: "failed", note: (e as Error).message.split("\n")[0] });
  } finally {
    saveState();
  }
}

if (!ctx.flags.plan) {
  // The address everything points at, now that hosting has had its say.
  const siteUrl = project.siteUrl ?? "http://localhost:3000";
  current = "core";
  ctx.app.set("SITE_URL", siteUrl);

  for (const s of active) {
    if (!s.finalize || !["done", "needs you"].includes(results.find((r) => r.s === s)?.status ?? "")) continue;
    current = s.id;
    console.log(bold(`${s.title}: finishing`));
    try {
      await s.finalize(ctx);
    } catch (e) {
      console.log(`  ${red("✗")} ${(e as Error).message}`);
      const r = results.find((x) => x.s === s)!;
      r.status = "failed";
      r.note = (e as Error).message.split("\n")[0];
    } finally {
      saveState();
    }
  }

  // Local dev gets the same values (handy for trying real sign-in and email on localhost).
  const local: Record<string, string> = Object.fromEntries(Object.entries(app).map(([k, v]) => [k, v.value]));
  local.SITE_URL = "http://localhost:3000";
  writeDotenv(path.join(CWD, ".env.local"), local, "# Written by `npm run setup`. Don't edit: change .env and run setup again.\n# Uses the real services. For sample data instead, run `npm run dev:demo`.");
}

// ---------- summary ----------

console.log(bold("\nSummary"));
for (const r of results.sort((a, b) => a.s.order - b.s.order)) {
  const icon = { done: green("✓"), planned: cyan("○"), skipped: dim("–"), failed: red("✗"), "needs you": yellow("…") }[r.status];
  console.log(`  ${icon} ${r.s.title.padEnd(32)} ${dim(r.note ?? r.status)}`);
}
if (!ctx.flags.plan) {
  const keys = Object.keys(app).sort();
  console.log(dim(`\n  App env (${keys.length}): ${keys.join(", ")}`));
  console.log(dim("  Written to .env.local" + (state.netlify?.siteId ? " and Netlify" : "")));
  if (project.siteUrl) console.log(`\n  Live site: ${cyan(project.siteUrl)}   Admin: ${cyan(`${project.siteUrl}/admin`)}`);
}

if (todos.length) {
  console.log(bold(yellow(`\nOnly you can do these (${todos.length}):`)));
  todos.forEach((t, i) => {
    console.log(`\n  ${bold(`${i + 1}. ${t.title}`)} ${dim(`[${t.service}]`)}`);
    for (const st of t.steps) console.log(`     ${st}`);
    t.links?.forEach((l, j) => console.log(`     ${t.links!.length > 1 ? `link ${j + 1}: ` : ""}${cyan(l)}`));
  });
  console.log(dim("\n  Then run `npm run setup` again. It picks up where it left off."));
  if (ctx.flags.open) for (const l of todos.flatMap((t) => t.links ?? [])) openUrl(l);
} else if (!ctx.flags.plan) {
  console.log(green("\nAll connected. Nothing left for you to do."));
}
console.log("");
process.exit(results.some((r) => r.status === "failed") ? 1 : 0);

function openUrl(url: string) {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
  spawn(cmd, [url], { stdio: "ignore", detached: true, shell: process.platform === "win32" }).unref();
}

function envExample() {
  const lines = [
    "# Copy to .env, fill in only the services you want, then run: npm run setup",
    "# Every key is optional. A service runs when its key is present and is skipped cleanly otherwise.",
    "# Never commit .env. The setup script writes generated values to .env.local and .setup/ (both gitignored).",
  ];
  for (const s of services) {
    lines.push("", `# ---- ${s.title} ----`);
    for (const i of s.inputs) {
      lines.push(`# ${i.help}`);
      if (i.link) lines.push(`#   Get it: ${i.link}`);
      if (i.how) lines.push(`#   ${i.how}`);
      lines.push(`${i.key}=`);
    }
  }
  lines.push(
    "",
    "# ---- Bring your own (optional) ----",
    "# Set any of these to use an existing resource instead of having setup create one.",
    ...PASSTHROUGH.map((k) => `# ${k}=`),
    "",
  );
  return lines.join("\n");
}
