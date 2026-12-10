"use client";

import { useActionState } from "react";
import { btnPrimary, field } from "@/components/ui";
import { addAdminEmail, type AddState } from "../actions";

export function AddPerson() {
  const [state, action, pending] = useActionState<AddState, FormData>(addAdminEmail, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="min-w-64 flex-1 text-sm font-semibold">
        Add an email (nothing is sent to them)
        <input name="email" type="email" required placeholder="name@example.com" className={field} />
      </label>
      <button disabled={pending} className={btnPrimary}>Add</button>
      {state.error && <p className="w-full text-sm text-red-700" role="alert">{state.error}</p>}
      {state.added && <p className="w-full text-sm text-emerald-700" role="status">{state.added} can sign in now.</p>}
    </form>
  );
}
