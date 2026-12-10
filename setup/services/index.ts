import type { Service } from "../lib/types";
import { cloudflare } from "./cloudflare";
import { core } from "./core";
import { google } from "./google";
import { netlify } from "./netlify";
import { r2 } from "./r2";
import { resend } from "./resend";
import { stripe } from "./stripe";
import { supabase } from "./supabase";

/** Every integration. Add a new one here (see docs/adding-a-service.md); they run sorted by `order`. */
export const services: Service[] = [core, cloudflare, netlify, supabase, r2, resend, stripe, google].sort((a, b) => a.order - b.order);

/**
 * App env vars a human may set directly in .env instead of having a service provision them
 * (bring your own Postgres, an existing Resend key, …). These pass straight through.
 */
export const PASSTHROUGH: string[] = [
  "DATABASE_URL",
  "SESSION_SECRET",
  "EMAIL_FROM",
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET",
  "R2_PUBLIC_URL",
  "STRIPE_WEBHOOK_SECRET",
];

export const SECRET_PASSTHROUGH = new Set(["DATABASE_URL", "SESSION_SECRET", "R2_SECRET_ACCESS_KEY", "STRIPE_WEBHOOK_SECRET"]);
