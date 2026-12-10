@AGENTS.md

# Template notes for agents

- Read README.md first. Integrations are opt-in: each is gated by `features` in `src/lib/config.ts` and must
  work (or hide) when its env vars are missing. Demo mode (PGlite in memory) must keep working with zero env.
- Setup script: `setup/` (one file per provider in `setup/services/`). Keep it idempotent; see
  docs/adding-a-service.md. `npm test` runs it end to end against `tests/fake-providers.ts`.
- `supabase/schema.sql` is applied automatically by the app and by setup: every statement must be re-runnable.
- Never ask the human to paste keys in chat; they go in `.env` (local) only.
- Netlify free plan: 300 credits/month, 15 per production deploy. Don't trigger needless deploys.
