// Shared class names for buttons, fields and cards (server and client components).

export const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2.5 font-semibold transition active:scale-[0.98] disabled:opacity-50";
export const btnPrimary = `${btn} bg-brand text-white hover:bg-brand-dark`;
export const btnSecondary = `${btn} bg-white text-ink ring-1 ring-ink/15 hover:bg-ink/5`;
export const btnDanger = `${btn} bg-red-700 text-white hover:bg-red-800`;
export const btnQuiet = `${btn} text-brand underline-offset-4 hover:underline`;
export const field =
  "mt-1.5 block w-full rounded-xl border-0 bg-white px-3.5 py-2.5 text-ink shadow-sm ring-1 ring-ink/15 placeholder:text-muted/60 focus:ring-2 focus:ring-brand focus:outline-none";
export const labelCls = "block text-sm font-semibold";
export const card = "rounded-2xl bg-white p-5 shadow-sm ring-1 ring-ink/10";
