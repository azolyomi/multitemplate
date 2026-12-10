// Everything a visitor reads on the public site. Change this file first when starting a new project.

export type Plan = {
  id: string;
  name: string;
  /** Shown as "$X" (or "from $X" when `from` is true). Whole dollars. */
  price: number;
  from?: boolean;
  /** "one-time", "per month", "per hour"... shown under the price. */
  unit?: string;
  description: string;
  features: string[];
  /** true: "Buy now" goes straight to Stripe Checkout (when Stripe is connected). Otherwise it opens the contact form. */
  checkout?: boolean;
  highlight?: boolean;
};

export const site = {
  name: "Your Service",
  tagline: "A short line that says what you do and for whom.",
  description: "One or two sentences for search engines and link previews.",
  /** Shown in the footer. Leave empty to hide. */
  location: "",
  hero: {
    title: "Do the thing you're great at.\nWe'll handle the rest.",
    body: "Replace this with two sentences about the service, the outcome customers get, and why you.",
    cta: "See pricing",
  },
  plans: [
    {
      id: "starter",
      name: "Starter",
      price: 49,
      unit: "one-time",
      description: "For trying it out.",
      features: ["One thing included", "Another thing", "Email support"],
      checkout: true,
    },
    {
      id: "standard",
      name: "Standard",
      price: 199,
      unit: "one-time",
      description: "What most customers pick.",
      features: ["Everything in Starter", "More of the thing", "Priority replies"],
      checkout: true,
      highlight: true,
    },
    {
      id: "custom",
      name: "Custom",
      price: 500,
      from: true,
      description: "Bigger or unusual jobs, quoted after a quick chat.",
      features: ["Tailored to you", "Invoice with deposit", "Pay by bank or card"],
    },
  ] satisfies Plan[],
  about: {
    title: "About",
    body: "Who you are, how you work, and why customers trust you. Two short paragraphs is plenty.",
  },
  contact: {
    title: "Get in touch",
    body: "Tell us a little about what you need and we'll reply within a day.",
  },
  /** Brand colors live in src/app/globals.css (@theme). */
};
