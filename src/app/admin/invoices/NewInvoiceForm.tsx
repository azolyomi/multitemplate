"use client";

import { useActionState } from "react";
import { btnPrimary, btnSecondary, field, labelCls } from "@/components/ui";
import { createInvoice, type InvoiceState } from "../actions";

export function NewInvoiceForm({ canSend, name, email, inquiry }: { canSend: boolean; name: string; email: string; inquiry: string }) {
  const [state, action, pending] = useActionState<InvoiceState, FormData>(createInvoice, {});
  return (
    <form action={action} key={state.n ?? 0} className="mt-4 grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="inquiry" value={inquiry} />
      <label className={labelCls}>Customer name<input name="name" required defaultValue={name} className={field} /></label>
      <label className={labelCls}>Customer email<input name="email" type="email" required defaultValue={email} className={field} /></label>
      <label className={`${labelCls} sm:col-span-2`}>What it&apos;s for<input name="description" required placeholder="Deposit for…" className={field} /></label>
      <label className={labelCls}>Amount (USD)<input name="amount" required inputMode="decimal" placeholder="250" className={field} /></label>
      <label className={labelCls}>Due in (days)<input name="due" type="number" min={1} max={90} defaultValue={14} className={field} /></label>
      {state.error && <p className="text-red-700 sm:col-span-2" role="alert">{state.error}</p>}
      {state.ok && <p className="text-emerald-700 sm:col-span-2" role="status">Done.</p>}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        {canSend && <button name="send" value="stripe" disabled={pending} className={btnPrimary}>Email bill (Stripe)</button>}
        <button name="send" value="none" disabled={pending} className={btnSecondary}>Just record it</button>
      </div>
    </form>
  );
}
