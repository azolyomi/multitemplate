import { demoMode, features, realMode } from "@/lib/config";

// Which integrations this deploy sees (true/false only, never values). `npm run setup` reads it
// after a deploy to confirm the environment variables arrived.
export function GET() {
  return Response.json({ ok: true, realMode, demoMode, features });
}
