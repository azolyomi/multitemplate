import "server-only";
import Stripe from "stripe";
import { config } from "./config";

export const stripeMode = (): "live" | "test" | "missing" =>
  !config.stripeKey ? "missing" : /^(sk|rk)_live_/.test(config.stripeKey) ? "live" : "test";

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!config.stripeKey) throw new Error("Stripe is not connected (STRIPE_SECRET_KEY is missing).");
  return (client ??= new Stripe(config.stripeKey, testServer()));
}

/** Automated tests can point Stripe at a pretend server. Never on a production deploy. */
function testServer(): Stripe.StripeConfig | undefined {
  const base = process.env.STRIPE_TEST_SERVER;
  if (!base || config.deployContext === "production") return undefined;
  const u = new URL(base);
  return { host: u.hostname, port: Number(u.port), protocol: u.protocol.replace(":", "") as "http" | "https", maxNetworkRetries: 0 };
}

export const money = (cents: number, currency = "usd") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
