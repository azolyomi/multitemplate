import "server-only";
import { site } from "@/content/site";

// Every environment variable the app reads lives here. `npm run setup` fills them in
// (.env.local for local dev, and the host's environment for production). See docs/services.md.

const env = (name: string) => process.env[name]?.trim() || undefined;
const list = (name: string) => (env(name) ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

export const config = {
  siteUrl: env("SITE_URL")?.replace(/\/+$/, ""),
  dbUrl: env("DATABASE_URL"),
  sessionSecret: env("SESSION_SECRET"),
  adminEmails: list("ADMIN_EMAILS"),
  googleClientId: env("GOOGLE_CLIENT_ID"),
  googleClientSecret: env("GOOGLE_CLIENT_SECRET"),
  resendKey: env("RESEND_API_KEY"),
  emailFrom: env("EMAIL_FROM") ?? `${site.name} <onboarding@resend.dev>`,
  /** Who gets contact-form notifications. Defaults to the admins. */
  notifyEmails: list("CONTACT_EMAIL_TO").length ? list("CONTACT_EMAIL_TO") : list("ADMIN_EMAILS"),
  r2: {
    accountId: env("R2_ACCOUNT_ID"),
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    bucket: env("R2_BUCKET"),
    publicUrl: env("R2_PUBLIC_URL")?.replace(/\/+$/, ""),
  },
  stripeKey: env("STRIPE_SECRET_KEY"),
  stripeWebhookSecret: env("STRIPE_WEBHOOK_SECRET"),
  /** Netlify deploy context, captured at build time in next.config.ts. */
  deployContext: process.env.DEPLOY_CONTEXT || "dev",
};

export const features = {
  database: Boolean(config.dbUrl),
  googleSignIn: Boolean(config.googleClientId && config.googleClientSecret),
  email: Boolean(config.resendKey),
  files: Boolean(
    config.r2.accountId && config.r2.accessKeyId && config.r2.secretAccessKey && config.r2.bucket && config.r2.publicUrl,
  ),
  payments: Boolean(config.stripeKey),
  paymentWebhook: Boolean(config.stripeKey && config.stripeWebhookSecret),
};

/** Email links work as a sign-in method whenever email can be sent. */
export const emailSignIn = features.email;

/** Real sign-in needs the database, a session secret, and at least one way to prove who you are. */
export const realMode =
  process.env.DEMO_MODE !== "1" && Boolean(features.database && config.sessionSecret && (features.googleSignIn || emailSignIn));

/**
 * Demo mode runs the whole admin on sample data in memory (PGlite), so the template works with
 * zero accounts connected (or with DEMO_MODE=1, see `npm run dev:demo`). Never on a production deploy.
 */
export const demoMode = !realMode && config.deployContext !== "production";
