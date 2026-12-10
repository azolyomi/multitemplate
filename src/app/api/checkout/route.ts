import { type NextRequest, NextResponse } from "next/server";
import { site } from "@/content/site";
import { features } from "@/lib/config";
import { stripe } from "@/lib/stripe";

// "Buy now" on a plan: a Stripe Checkout page for the plan's price. Prices come from
// src/content/site.ts, so there is nothing to create in the Stripe dashboard first.

export async function POST(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const form = await req.formData();
  const plan = site.plans.find((p) => p.id === form.get("plan") && p.checkout);
  if (!plan || !features.payments) return NextResponse.redirect(`${origin}/contact?plan=${plan?.id ?? ""}`, 303);
  try {
    const session = await stripe().checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: { currency: "usd", unit_amount: plan.price * 100, product_data: { name: `${site.name}: ${plan.name}` } },
        },
      ],
      customer_creation: "always",
      metadata: { plan: plan.id },
      success_url: `${origin}/thanks?session={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/#pricing`,
    });
    return NextResponse.redirect(session.url!, 303);
  } catch (e) {
    console.error("[checkout]", e);
    return NextResponse.redirect(`${origin}/contact?plan=${plan.id}`, 303);
  }
}
