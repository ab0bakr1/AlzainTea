// src/components/checkout/StripePaymentForm.tsx
// نموذج الدفع المدمج داخل المتجر (Stripe Payment Element عبر Checkout Sessions: ui_mode "elements").
// - لا تُخزَّن بيانات البطاقة عندنا: حقولها داخل iframe من Stripe، ولا تمر عبر React State أو الخادم.
// - نجاح الواجهة لا يعني نجاح الدفع: الطلب لا يُؤكَّد إلا عبر Webhook، وصفحة النتيجة تقرأ الحالة من الخادم.
// - الرفض لا ينهي الطلب ولا الجلسة: يعيد العميل المحاولة على الجلسة نفسها.
// يُحمَّل بـ dynamic (ssr: false) من CheckoutView فلا يُحمَّل Stripe.js لعملاء الخليج.

"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { AlertCircle, Lock } from "lucide-react";
import { loadStripe, type Appearance, type Stripe } from "@stripe/stripe-js";
import {
  CheckoutElementsProvider,
  PaymentElement,
  useCheckoutElements,
} from "@stripe/react-stripe-js/checkout";
import StepHeading from "@/components/checkout/StepHeading";

type Props = {
  clientSecret: string;
  /** الإجمالي النهائي منسَّقاً (من الخادم) */
  totalLabel: string;
  /** يغلق النموذج ويعيد العميل لتعديل الطلب (الجلسة المفتوحة تبقى صالحة حتى تُستبدل أو تنتهي) */
  onEdit: () => void;
};

// نسخة واحدة من Stripe.js لكل لغة (loadStripe لا يجوز استدعاؤه في كل رسم)
const stripeByLocale = new Map<string, Promise<Stripe | null>>();
function getStripe(locale: "ar" | "en"): Promise<Stripe | null> | null {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!key) return null;
  let p = stripeByLocale.get(locale);
  if (!p) {
    p = loadStripe(key, { locale });
    stripeByLocale.set(locale, p);
  }
  return p;
}

/** Stripe لا يقبل var(--x): نقرأ القيم الفعلية من متغيرات التصميم الحالية (فاتح/داكن) */
function readAppearance(isDark: boolean): Appearance {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    theme: isDark ? "night" : "stripe",
    variables: {
      colorPrimary: v("--color-primary", "#c9a45c"),
      colorBackground: v("--color-bg", "#fffdf8"),
      colorText: v("--color-text-primary", "#1b1712"),
      colorTextSecondary: v("--color-text-secondary", "#5e5546"),
      colorDanger: v("--color-danger", "#b3382c"),
      fontFamily: 'system-ui, "Segoe UI", Tahoma, sans-serif',
      borderRadius: "12px",
      spacingUnit: "4px",
    },
  };
}

function PayForm({ totalLabel, onEdit }: Pick<Props, "totalLabel" | "onEdit">) {
  const t = useTranslations("checkout.stripeForm");
  const result = useCheckoutElements();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current || result.type !== "success" || !result.checkout.canConfirm) return;

    lock.current = true; // يمنع النقر المتكرر قبل أن يُعاد الرسم
    setBusy(true);
    setError(null);
    try {
      // returnUrl محدد عند إنشاء الجلسة في الخادم؛ عند النجاح يحوّلنا Stripe إليه (بعد 3D Secure إن لزم)
      const confirmed = await result.checkout.confirm();
      if (confirmed.type === "error") {
        setError(confirmed.error.message || t("genericError"));
        lock.current = false;
        setBusy(false);
      }
      // عند النجاح يبقى القفل مفعّلاً أثناء الانتقال
    } catch {
      setError(t("genericError"));
      lock.current = false;
      setBusy(false);
    }
  }

  if (result.type === "loading") {
    return <div className="h-40 animate-pulse rounded-[var(--radius-xl)] bg-[var(--color-form)]" aria-busy="true" />;
  }

  if (result.type === "error") {
    return (
      <div className="space-y-4">
        <p role="alert" className="flex items-start gap-3 text-sm font-medium text-[var(--color-danger)]">
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>{t("sessionError")}</span>
        </p>
        <button type="button" onClick={onEdit} className="ds-btn ds-btn-outline px-6">
          {t("editOrder")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <PaymentElement />

      {error && (
        <p
          role="alert"
          className="flex items-start gap-3 rounded-[var(--radius-xl)] border border-[var(--color-danger)] bg-[var(--color-danger-bg)] p-4 text-sm font-medium text-[var(--color-danger)]"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>{error}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onEdit} disabled={busy} className="ds-btn ds-btn-outline px-6">
          {t("editOrder")}
        </button>
        <button
          type="submit"
          disabled={!result.checkout.canConfirm || busy}
          className="ds-btn ds-btn-primary min-h-[52px] px-8 text-base disabled:opacity-60"
        >
          <Lock size={18} aria-hidden />
          {busy ? t("processing") : t("pay", { amount: totalLabel })}
        </button>
      </div>

      <p className="flex items-start gap-2 text-xs leading-6 text-[var(--color-text-secondary)]">
        <Lock size={14} className="mt-1 shrink-0" aria-hidden />
        <span>{t("secure")}</span>
      </p>
    </form>
  );
}

export default function StripePaymentForm({ clientSecret, totalLabel, onEdit }: Props) {
  const t = useTranslations("checkout.stripeForm");
  const locale = useLocale() === "ar" ? "ar" : "en";
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const [appearance, setAppearance] = useState<Appearance | null>(null);
  useEffect(() => {
    // بعد أن يطبّق next-themes الصنف الجديد على الصفحة نقرأ الألوان الفعلية
    const id = requestAnimationFrame(() => setAppearance(readAppearance(isDark)));
    return () => cancelAnimationFrame(id);
  }, [isDark]);

  const stripe = getStripe(locale);

  return (
    <section
      className="space-y-5 rounded-[var(--radius-xl)] border border-[var(--border-color-strong)] bg-[var(--color-bg)] p-5 md:p-6"
      aria-labelledby="stripe-pay-heading"
    >
      <StepHeading id="stripe-pay-heading" as="h3">
        {t("title")}
      </StepHeading>

      {!stripe ? (
        <p role="alert" className="flex items-start gap-3 text-sm font-medium text-[var(--color-danger)]">
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>{t("missingKey")}</span>
        </p>
      ) : !appearance ? (
        <div className="h-40 animate-pulse rounded-[var(--radius-xl)] bg-[var(--color-form)]" aria-busy="true" />
      ) : (
        // key: إعادة تهيئة النموذج عند تبديل الوضع الفاتح/الداكن ليأخذ Stripe الألوان الجديدة
        <CheckoutElementsProvider
          key={isDark ? "dark" : "light"}
          stripe={stripe}
          options={{ clientSecret, elementsOptions: { appearance } }}
        >
          <PayForm totalLabel={totalLabel} onEdit={onEdit} />
        </CheckoutElementsProvider>
      )}
    </section>
  );
}