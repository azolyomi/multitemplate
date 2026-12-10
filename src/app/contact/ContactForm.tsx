"use client";

import { useActionState } from "react";
import { btnPrimary, field, labelCls } from "@/components/ui";
import type { Plan } from "@/content/site";
import { submitContact, type ContactState } from "./actions";

export function ContactForm({ plans, plan }: { plans: Pick<Plan, "id" | "name">[]; plan?: string }) {
  const [state, action, pending] = useActionState<ContactState, FormData>(submitContact, { ok: false });
  if (state.ok) {
    return (
      <p className="rounded-2xl bg-brand-soft p-6 text-center text-lg font-semibold" role="status">
        Thanks! Your message is on its way. We&apos;ll reply soon.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelCls}>
          Name
          <input name="name" required autoComplete="name" className={field} />
        </label>
        <label className={labelCls}>
          Email
          <input name="email" type="email" required autoComplete="email" className={field} />
        </label>
        <label className={labelCls}>
          Phone <span className="font-normal text-muted">(optional)</span>
          <input name="phone" type="tel" autoComplete="tel" className={field} />
        </label>
        <label className={labelCls}>
          Interested in
          <select name="plan" defaultValue={plan ?? ""} className={field}>
            <option value="">Not sure yet</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>
      <label className={labelCls}>
        Message
        <textarea name="message" required rows={5} className={field} />
      </label>
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {state.error && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-red-800" role="alert">{state.error}</p>
      )}
      <button disabled={pending} className={`${btnPrimary} w-full sm:w-auto`}>
        {pending ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
