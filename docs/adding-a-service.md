# Adding a service

A service is one file in `setup/services/` that exports a `Service` (see `setup/lib/types.ts`).

```ts
import { makeApi } from "../lib/http";
import type { Service } from "../lib/types";

export const posthog: Service = {
  id: "posthog",
  title: "PostHog (analytics)",
  order: 70,                       // after hosting created the site (15), before hosting pushes env (finalize)
  inputs: [{ key: "POSTHOG_PERSONAL_API_KEY", help: "…", link: "https://…", how: "Open the link > …" }],
  outputs: ["NEXT_PUBLIC_POSTHOG_KEY"],
  enabled: (ctx) => Boolean(ctx.input("POSTHOG_PERSONAL_API_KEY")) || "no POSTHOG_PERSONAL_API_KEY",
  plan: (ctx) => [`project "${ctx.project.slug}"`],
  async run(ctx) {
    const api = makeApi("PostHog", process.env.POSTHOG_API_BASE ?? "https://us.posthog.com", {
      Authorization: `Bearer ${ctx.input("POSTHOG_PERSONAL_API_KEY")}`,
    });
    const s = ctx.state<{ projectId?: number; key?: string }>("posthog");
    // 1. find by saved id or by name, 2. create if missing, 3. save ids/secrets right away
    // ...
    ctx.app.set("NEXT_PUBLIC_POSTHOG_KEY", s.key!);
  },
};
```

Then:

1. Add it to the list in `setup/services/index.ts`.
2. Read its env vars in `src/lib/config.ts` and gate the feature on them (`features.x`), so the app works
   with or without it. Show it on `/admin/integrations`.
3. `npm run setup -- --env-example` to refresh `.env.example`.
4. Add its endpoints to `tests/fake-providers.ts` and a check to `tests/setup.test.ts` (`npm test`).

## Rules that keep setup fast and safe to re-run

- **Find before create.** Look up by the id in `ctx.state`, then by name (`ctx.project.slug`), and only then create.
- **Save secrets the moment you get them** (`ctx.saveState()`): providers show tokens once.
- **If a secret is lost, rotate it** (delete the old token by name, make a new one) rather than fail.
- **Only call `ctx.app.set` with final values.** Netlify gets a new build only when a value actually changed.
- **Use `ctx.todo()` for anything a person must do**, with exact clicks and a deep link. Nothing else should stop the run.
- **Throw with a useful message** on real errors; the runner marks that one service failed and carries on.
- **Respect what's in `.env`.** If the human set an app var directly (`ctx.app.provided(key)`), don't provision it.
- **Shared plumbing** goes on `ctx.shared` (e.g. `ctx.shared.cloudflare.upsertDns` for any DNS record).
- **Base URL from an env var** (`X_API_BASE`) so the fake-API test can point at it.
