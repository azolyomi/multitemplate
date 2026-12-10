import { type NextRequest } from "next/server";
import { config, features } from "@/lib/config";
import { markInvoice, recordOrder } from "@/lib/payments";
import { stripe } from "@/lib/stripe";

// Stripe calls this when a bill is paid or cancelled, or a Checkout purchase completes.
// Events: src/lib/stripe-events.ts. `npm run setup` creates the endpoint in Stripe and stores its signing secret (STRIPE_WEBHOOK_SECRET).

export async function POST(req: NextRequest) {
  if (!features.paymentWebhook) return new Response("not set up", { status: 503 });
  const body = await req.text();
  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(body, req.headers.get("stripe-signature") ?? "", config.stripeWebhookSecret!);
  } catch {
    return new Response("bad signature", { status: 400 });
  }

  switch (event.type) {
    case "invoice.paid": {
      const inv = event.data.object;
      const t = inv.status_transitions?.paid_at;
      if (inv.id) await markInvoice(inv.id, "paid", t ? new Date(t * 1000) : undefined);
      break;
    }
    case "invoice.voided":
    case "invoice.marked_uncollectible":
      if (event.data.object.id) await markInvoice(event.data.object.id, "void");
      break;
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await recordOrder(event.data.object);
      break;
  }
  return Response.json({ received: true });
}
