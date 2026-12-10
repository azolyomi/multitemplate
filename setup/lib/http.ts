// A tiny fetch wrapper for provider APIs. Errors name the provider and show its message,
// never the token.

export class ApiError extends Error {
  constructor(
    public provider: string,
    public status: number,
    public body: unknown,
    method: string,
    path: string,
  ) {
    super(`${provider} ${method} ${path} failed (${status}): ${summarize(body)}`);
  }
}

function summarize(body: unknown): string {
  if (typeof body === "string") return body.slice(0, 300);
  const b = body as Record<string, unknown> | null;
  const errs = b?.errors as { message?: string; code?: number }[] | undefined;
  if (Array.isArray(errs) && errs.length) return errs.map((e) => `${e.message ?? ""}${e.code ? ` [${e.code}]` : ""}`).join("; ");
  const msg = b?.message ?? (b?.error as { message?: string })?.message ?? b?.error ?? b?.msg;
  return typeof msg === "string" ? msg : JSON.stringify(body).slice(0, 300);
}

export type Api = {
  <T = unknown>(method: string, path: string, body?: unknown, opts?: { form?: boolean; allow?: number[] }): Promise<T>;
  base: string;
};

/** `api("GET", "/path")` → parsed JSON. `allow: [404]` returns null instead of throwing for those statuses. */
export function makeApi(provider: string, base: string, headers: Record<string, string>): Api {
  const fn = async (method: string, path: string, body?: unknown, opts: { form?: boolean; allow?: number[] } = {}) => {
    const h: Record<string, string> = { Accept: "application/json", ...headers };
    let payload: string | undefined;
    if (body !== undefined) {
      if (opts.form) {
        h["Content-Type"] = "application/x-www-form-urlencoded";
        payload = formEncode(body as Record<string, unknown>);
      } else {
        h["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
      }
    }
    let res: Response | undefined;
    for (let attempt = 0; ; attempt++) {
      try {
        res = await fetch(base + path, { method, headers: h, body: payload });
        if ((res.status === 429 || res.status >= 502) && attempt < 3) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        break;
      } catch (e) {
        if (attempt >= 3) throw new Error(`${provider}: could not reach ${base} (${(e as Error).message})`);
        await sleep(1000 * 2 ** attempt);
      }
    }
    const text = await res!.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* keep text */
    }
    if (!res!.ok) {
      if (opts.allow?.includes(res!.status)) return null;
      throw new ApiError(provider, res!.status, data, method, path);
    }
    return data;
  };
  return Object.assign(fn, { base }) as Api;
}

/** Stripe-style form encoding: a[b]=c, list[]=x. */
export function formEncode(obj: Record<string, unknown>, prefix = ""): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => parts.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`));
    else if (typeof v === "object") parts.push(formEncode(v as Record<string, unknown>, key));
    else parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return parts.filter(Boolean).join("&");
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls `check` until it returns a value, or throws after `timeoutMs`. */
export async function waitFor<T>(what: string, check: () => Promise<T | null | undefined | false>, timeoutMs = 300_000): Promise<T> {
  const every = Number(process.env.SETUP_POLL_MS ?? 5000);
  const until = Date.now() + timeoutMs;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}. Run setup again in a minute; it picks up where it left off.`);
    await sleep(every);
  }
}
