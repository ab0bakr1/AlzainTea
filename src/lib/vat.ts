// src/lib/vat.ts
// نسب ضريبة القيمة المضافة حسب دولة الشحن — مصدر واحد مشترك بين الخادم (checkout.service)
// والواجهة (CheckoutView)، كي يطابق المبلغ المعروض للعميل المبلغ الذي يُحاسَب عليه.
// TODO: نقلها لاحقاً إلى إعدادات قابلة للتعديل من لوحة تحكم الإدارة بدل تثبيتها في الكود.

export const VAT_RATES: Record<string, number> = {
  SA: 0.15,
  AE: 0.05,
  OM: 0.05,
  BH: 0.1,
  QA: 0,
  KW: 0,
  US: 0,
  GB: 0.2,
};

export function vatRateFor(country: string): number {
  return VAT_RATES[country.toUpperCase()] ?? 0;
}
