// Shared by the webhook route and the setup script (no server-only imports here).

/** What the Stripe webhook listens for. The setup script subscribes to the same list. */
export const WEBHOOK_EVENTS = [
  "invoice.paid",
  "invoice.voided",
  "invoice.marked_uncollectible",
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
] as const;
