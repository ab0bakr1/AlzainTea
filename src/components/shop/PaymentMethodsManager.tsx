"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { createSetupIntent, deletePaymentMethod, fetchPaymentMethods, setDefaultPaymentMethod, syncSetupIntent } from "@/services/checkout.service";
import { AddCardElement } from "@/components/checkout/StripePaymentElement";

export default function PaymentMethodsManager() {
  const locale = useLocale(); const ar = locale === "ar";
  const { status, data: session } = useSession();
  const cardsQuery = useQuery({ queryKey: ["payment-methods"], queryFn: fetchPaymentMethods, enabled: status === "authenticated" });
  const cards = cardsQuery.data ?? []; const busy = cardsQuery.isFetching;
  const [mutating, setMutating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null); const [error, setError] = useState("");
  if (status !== "authenticated" || !session?.user) return null;
  async function refresh() { await cardsQuery.refetch(); }
  async function addCard() { setMutating(true); setError(""); try { setSecret(await createSetupIntent()); } catch { setError(ar ? "تعذر بدء إضافة البطاقة" : "Could not start card setup"); } finally { setMutating(false); } }
  async function remove(id: string) { setMutating(true); setError(""); try { await deletePaymentMethod(id); await refresh(); } catch { setError(ar ? "تعذر حذف البطاقة. حاول مجدداً." : "Could not remove the card. Please retry."); } finally { setMutating(false); } }
  async function makeDefault(id: string) { setMutating(true); try { await setDefaultPaymentMethod(id); await refresh(); } catch { setError(ar ? "تعذر تغيير البطاقة الافتراضية" : "Could not update the default card"); } finally { setMutating(false); } }
  return <section className="space-y-5 rounded-[var(--radius-2xl)] border border-[var(--border-color)] bg-[var(--color-bg)] p-6" aria-labelledby="payment-methods-title">
    <div className="flex items-center justify-between gap-3"><h2 id="payment-methods-title" className="text-xl font-bold">{ar ? "وسائل الدفع" : "Payment methods"}</h2>
      {!secret && <button type="button" disabled={busy || mutating} onClick={addCard} className="ds-btn ds-btn-primary">{ar ? "إضافة بطاقة" : "Add card"}</button>}</div>
    {error && <p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
    {secret && <AddCardElement clientSecret={secret} labels={{ save: ar ? "حفظ البطاقة" : "Save card", saving: ar ? "جارٍ الحفظ…" : "Saving…" }} onError={setError} onDone={async (id) => { try { await syncSetupIntent(id); setSecret(null); await refresh(); } catch { setError(ar ? "تم التحقق من البطاقة لكن تعذر تحديث القائمة. أعد تحميل الصفحة." : "Card setup succeeded but the list could not refresh. Reload the page."); } }} />}
    {cards.length === 0 && !secret && <p className="text-sm text-[var(--color-text-secondary)]">{ar ? "لا توجد بطاقات محفوظة في حسابك." : "You have no saved cards."}</p>}
    {cards.map((card) => <div key={card.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-color)] p-4">
      <div className="min-w-0 flex-1"><p className="font-semibold capitalize" dir="ltr">{card.brand} •••• {card.last4}</p><p className="text-sm text-[var(--color-text-secondary)]" dir="ltr">{String(card.expMonth).padStart(2,"0")}/{card.expYear}</p>
        {card.isDefault && <span className="text-xs font-semibold text-[var(--color-accent-text)]">{ar ? "افتراضية" : "Default"}</span>}</div>
      {!card.isDefault && <button type="button" disabled={busy || mutating} onClick={() => makeDefault(card.id)} className="text-sm underline">{ar ? "تعيين كافتراضية" : "Make default"}</button>}
      <button type="button" disabled={busy || mutating} onClick={() => remove(card.id)} className="text-sm text-[var(--color-danger)] underline">{ar ? "حذف" : "Remove"}</button>
    </div>)}
  </section>;
}
