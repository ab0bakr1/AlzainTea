"use client";

import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { useState } from "react";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

function PaymentForm({ clientSecret, returnUrl, savedPaymentMethodId, labels }: {
  clientSecret: string; returnUrl: string; savedPaymentMethodId?: string;
  labels: { confirm: string; processing: string; error: string };
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    if (!stripe || (!savedPaymentMethodId && !elements) || busy) return;
    setBusy(true); setError("");
    const result = savedPaymentMethodId
      ? await stripe.confirmCardPayment(clientSecret, { payment_method: savedPaymentMethodId }, { handleActions: true })
      : await stripe.confirmPayment({ elements: elements!, clientSecret, confirmParams: { return_url: returnUrl }, redirect: "if_required" });
    if (result.error) { setError(result.error.message ?? labels.error); setBusy(false); return; }
    if (result.paymentIntent?.status === "succeeded" || result.paymentIntent?.status === "processing") {
      window.location.assign(returnUrl);
      return;
    }
    setError(labels.error); setBusy(false);
  }
  return <div className="space-y-4">
    {!savedPaymentMethodId && <PaymentElement options={{ layout: "tabs" }} />}
    {error && <p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
    <button type="button" onClick={confirm} disabled={!stripe || busy} className="ds-btn ds-btn-primary w-full disabled:opacity-60">
      {busy ? labels.processing : labels.confirm}
    </button>
  </div>;
}

export function StripePaymentElement(props: {
  clientSecret: string; returnUrl: string; savedPaymentMethodId?: string;
  labels: { confirm: string; processing: string; error: string };
}) {
  if (!stripePromise) return <p role="alert" className="text-sm text-[var(--color-danger)]">Stripe is not configured.</p>;
  return <Elements stripe={stripePromise} options={{ clientSecret: props.clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#c9a45c", borderRadius: "12px" } } }}>
    <PaymentForm {...props} />
  </Elements>;
}

function SetupForm({ onDone, onError, returnUrl, labels }: { onDone: (paymentMethodId: string) => void; onError: (value: string) => void; returnUrl: string; labels: { save: string; saving: string } }) {
  const stripe = useStripe(); const elements = useElements(); const [busy, setBusy] = useState(false);
  async function save() {
    if (!stripe || !elements || busy) return;
    setBusy(true);
    const result = await stripe.confirmSetup({ elements, confirmParams: { return_url: returnUrl }, redirect: "if_required" });
    if (result.error) { onError(result.error.message ?? labels.save); setBusy(false); return; }
    onDone(result.setupIntent.id);
  }
  return <div className="space-y-4"><PaymentElement options={{ layout: "tabs" }} />
    <button type="button" onClick={save} disabled={!stripe || busy} className="ds-btn ds-btn-primary">{busy ? labels.saving : labels.save}</button>
  </div>;
}

export function AddCardElement({ clientSecret, onDone, onError, labels }: { clientSecret: string; onDone: (paymentMethodId: string) => void; onError: (value: string) => void; labels: { save: string; saving: string } }) {
  if (!stripePromise) return <p role="alert" className="text-sm text-[var(--color-danger)]">Stripe is not configured.</p>;
  return <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#c9a45c", borderRadius: "12px" } } }}>
    <SetupForm onDone={onDone} onError={onError} returnUrl={`${window.location.origin}/account`} labels={labels} />
  </Elements>;
}
