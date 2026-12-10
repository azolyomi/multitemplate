import type { Api } from "./http";

/** A key a human puts in .env for a service. */
export type Input = {
  key: string;
  /** One line: what it is. */
  help: string;
  /** Where to get it (deep link). */
  link?: string;
  /** Exact clicks, shown in .env.example and `npm run setup -- --list`. */
  how?: string;
  optional?: boolean;
};

/**
 * One integration. To add a provider: write setup/services/<name>.ts exporting a Service, add it
 * to setup/services/index.ts, and read its app env vars in src/lib/config.ts. See docs/adding-a-service.md.
 */
export type Service = {
  id: string;
  title: string;
  /** Lower runs first. Hosting creates the site early (so others know the URL) and pushes env last. */
  order: number;
  inputs: Input[];
  /** App env vars this service sets (names only, for docs and the summary). */
  outputs?: string[];
  /** Whether to run. Usually: its key is in .env. Return a string to explain why it's skipped. */
  enabled(ctx: Ctx): boolean | string;
  /** Short lines describing what run() will do, for `--plan`. */
  plan?(ctx: Ctx): string[];
  run(ctx: Ctx): Promise<void>;
  /** Runs after every service's run(), in the same order. Hosting uses it to push env vars and deploy. */
  finalize?(ctx: Ctx): Promise<void>;
};

export type AppVar = { value: string; secret: boolean; from: string };

/** `blocking: false` = nice to have (the service still counts as done), e.g. Stripe activation while still in test mode. */
export type Todo = { service: string; title: string; steps: string[]; links?: string[]; blocking?: boolean };

export type Cloudflare = {
  api: Api;
  accountId: string;
  /** The zone for DOMAIN, when DOMAIN is set and the zone exists on this account. */
  zone?: { id: string; name: string; status: string };
  /** Creates or updates one DNS record (matched by type + name). Returns what changed. */
  upsertDns(r: { type: string; name: string; content: string; priority?: number; proxied?: boolean; ttl?: number }): Promise<"created" | "updated" | "same">;
};

export type Ctx = {
  /** Values from .env (and the shell environment, which wins). */
  input(key: string): string | undefined;
  /** Generated or provisioned values the app needs, pushed to the host and written to .env.local. */
  app: {
    set(key: string, value: string, opts?: { secret?: boolean }): void;
    get(key: string): string | undefined;
    /** True when the human set this app var directly in .env (then services should not provision it). */
    provided(key: string): boolean;
    all(): Record<string, AppVar>;
  };
  project: {
    /** Lowercase slug for resource names: bucket, Supabase project, Netlify site. */
    slug: string;
    name: string;
    domain?: string;
    /** Public https address of the live site, once known. */
    siteUrl?: string;
    adminEmails: string[];
    repo?: string;
    /** Absolute path of the template (where supabase/schema.sql lives). */
    root: string;
  };
  /** Per-service saved ids and secrets (.setup/state.json, gitignored). */
  state<T extends Record<string, unknown> = Record<string, unknown>>(serviceId: string): T;
  saveState(): void;
  /** Shared handles between services. */
  shared: { cloudflare?: Cloudflare; [k: string]: unknown };
  log(msg: string): void;
  ok(msg: string): void;
  warn(msg: string): void;
  /** Something only a human can do. Collected and printed at the end with links. */
  todo(t: Omit<Todo, "service">): void;
  flags: { plan: boolean; deploy: boolean; open: boolean };
};
