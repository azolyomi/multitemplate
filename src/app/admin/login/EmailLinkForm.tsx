"use client";

import { useActionState } from "react";
import { btnSecondary, field, labelCls } from "@/components/ui";
import { requestLoginLink, type LinkState } from "../actions";

export function EmailLinkForm() {
  const [state, action, pending] = useActionState<LinkState, FormData>(requestLoginLink, {});
  if (state.sent) {
    return (
      <p className="rounded-xl bg-brand-soft px-4 py-3" role="status">
        If <strong>{state.sent}</strong> can sign in, a link is on its way. It works once, for 15 minutes.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <label className={labelCls}>
        Email me a sign-in link
        <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" className={field} />
      </label>
      {state.error && <p className="text-sm text-red-700" role="alert">{state.error}</p>}
      <button disabled={pending} className={`${btnSecondary} w-full`}>{pending ? "Sending…" : "Send link"}</button>
    </form>
  );
}
