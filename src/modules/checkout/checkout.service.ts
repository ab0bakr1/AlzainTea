import { ApiError } from "@/lib/api-error";
import { toSmallestUnit } from "@/lib/currency";
import { currencyForCountry, convertUsdToLocal, toMinorUnits, roundForCurrency } from "@/lib/gcc-currency";
import { validateCart } from "@/modules/cart/cart.service";
import { calculateShipping } from "@/modules/shipping/shipping.service";
import { validateCoupon } from "@/modules/coupons/coupon.service";
import { assertAddressOwnership } from "@/modules/addresses/address.service";
import {
  createOrderWithStockReservation,
  findOpenPendingStripeOrders,
  findReusablePendingOrder,
  releaseReservedStock,
} from "./checkout.repository";
import { CreateCheckoutSessionInput } from "./checkout.validators";
import {
  createPaymentSession,
  expirePaymentSession,
  resolveGateway,
  resumePaymentSession,
} from "@/modules/payments/payment.service";
import { PAYMENT_SESSION_TTL_MINUTES } from "@/modules/payments/payment.types";
import { signTrackingToken } from "./order-tracking";
import { vatRateFor } from "@/lib/vat";
import { createHash } from "node:crypto";


function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/** ما يعيده createCheckout للواجهة: إما رابط بوابة مستضافة، أو clientSecret لنموذج الدفع المدمج */
export interface CheckoutResponse {
  orderId: string;
  trackingToken: string;
  gateway: string;
  checkoutUrl?: string;
  clientSecret?: string;
  /** الإجمالي النهائي كما حسبه الخادم (بعملة الطلب) — مرجع العرض للعميل */
  total: number;
  currency: string;
  /** الدفع مكتمل لدى المزوّد وينتظر تأكيد الـ Webhook: لا تُنشأ جلسة جديدة */
  paymentInProgress?: boolean;
}

/**
 * بصمة الطلب المطلوب (من مدخلات العميل لا من الأسعار): نفس المستخدم + نفس السلة + العنوان + الكوبون.
 * تُحسب قبل validateCart عمداً (راجع createCheckout)، وسعر الطلب المفتوح يبقى كما عُرض عند إنشائه.
 */
function buildCheckoutKey(p: {
  userId: string;
  items: { productId: string; variantId?: string; quantity: number }[];
  addressId: string;
  country: string;
  couponCode?: string;
  vatNumber?: string;
}): string {
  const items = p.items.map((i) => `${i.productId}:${i.variantId ?? ""}:${i.quantity}`).sort();
  return createHash("sha256")
    .update(
      JSON.stringify({
        u: p.userId,
        i: items,
        a: p.addressId,
        c: p.country,
        k: (p.couponCode ?? "").trim().toUpperCase(),
        v: (p.vatNumber ?? "").trim(),
      })
    )
    .digest("hex");
}

/** إن وُجد طلب Stripe مفتوح مطابق نعيد جلسته نفسها (إعادة تحميل/إعادة محاولة) بدل طلب جديد */
async function resumeOpenCheckout(userId: string, checkoutKey: string): Promise<CheckoutResponse | null> {
  const since = new Date(Date.now() - PAYMENT_SESSION_TTL_MINUTES * 60_000);
  const existing = await findReusablePendingOrder(userId, checkoutKey, since);
  if (!existing?.paymentRef) return null;

  let resumed;
  try {
    resumed = await resumePaymentSession("stripe", existing.paymentRef);
  } catch (err) {
    console.error(`[checkout] تعذر قراءة جلسة الدفع order=${existing.id}`, err);
    return null;
  }
  if (!resumed) return null;

  const base = {
    orderId: existing.id,
    trackingToken: signTrackingToken(existing.id),
    gateway: "stripe",
    total: Number(existing.total),
    currency: existing.currency,
  };

  if (resumed.state === "COMPLETE") return { ...base, paymentInProgress: true };
  if (resumed.state === "OPEN") {
    return resumed.clientSecret || resumed.url
      ? { ...base, clientSecret: resumed.clientSecret, checkoutUrl: resumed.url }
      : null;
  }

  // انتهت الجلسة: نحرر حجزها ونكمل بطلب جديد
  await releaseReservedStock(existing.id, "انتهت صلاحية جلسة الدفع").catch((err) =>
    console.error(`[checkout] تعذر تحرير المخزون order=${existing.id}`, err)
  );
  return null;
}

/**
 * ينهي طلبات Stripe المفتوحة السابقة للمستخدم (سلة/عنوان مختلف) ويحرر حجزها قبل إنشاء الجديد،
 * فلا يتراكم حجز مخزون لطلبات مهجورة. لا يحرر مخزون جلسة لم نتأكد أنها انتهت (قد تكون دُفعت).
 * أي فشل هنا لا يمنع الدفع الجديد: الـ Cron يعالج ما تبقى بعد المهلة.
 */
async function supersedeOpenCheckouts(userId: string): Promise<void> {
  try {
    const open = await findOpenPendingStripeOrders(userId);
    const graceMs = 2 * 60_000; // طلب بلا paymentRef قد يكون قيد الإنشاء الآن في تبويب آخر
    for (const o of open) {
      if (!o.paymentRef) {
        if (Date.now() - o.createdAt.getTime() > graceMs) {
          await releaseReservedStock(o.id, "طلب لم تُنشأ له جلسة دفع");
        }
        continue;
      }
      const result = await expirePaymentSession("stripe", o.paymentRef);
      if (result === "EXPIRED") {
        await releaseReservedStock(o.id, "أُنهي لبدء عملية دفع أحدث لنفس العميل");
      }
    }
  } catch (err) {
    console.error("[checkout] تعذر إنهاء طلبات الدفع المفتوحة السابقة", err);
  }
}

export interface CheckoutUser {
  id: string;
  email?: string | null;
}

export async function createCheckout(input: CreateCheckoutSessionInput, user: CheckoutUser) {
  // تسجيل الدخول إلزامي للشراء: لا طلبات ضيوف (راجع POST /api/checkout/session)
  const userId = user.id;

  // 0) عنوان الشحن أولاً — هو مصدر الحقيقة لدولة الطلب (الشحن/الضريبة/العملة/البوابة).
  // لو قبلنا input.country كما هو لأمكن إرسال دولة بضريبة 0% مع عنوان في دولة أخرى.
  const address = await assertAddressOwnership(userId, input.addressId);
  const country = address.country.toUpperCase();
  if (country !== input.country.toUpperCase()) {
    throw new ApiError("ADDRESS_COUNTRY_MISMATCH", "دولة الطلب لا تطابق دولة عنوان الشحن المختار", 400);
  }
  const shippingAddressId = address.id;

  // 1) بوابة الدفع: خليجية (Tap أو Moyasar حسب PAYMENT_PROVIDER في .env) لدول الخليج،
  // أو Stripe لبقية الدول.
  const gateway = resolveGateway(country);
  const orderCurrency = gateway === "stripe" ? "USD" : currencyForCountry(country);
  if (!orderCurrency) {
    // احتياطي دفاعي فقط: لا يجب أن يحدث طالما resolveGateway وcurrencyForCountry
    // متوافقتان على نفس قائمة دول الخليج المدعومة.
    throw new ApiError("VALIDATION_ERROR", "تعذر تحديد عملة الدفع لهذه الدولة", 400);
  }

  // 2) Stripe: إعادة استخدام الطلب المفتوح نفسه، أو إنهاء المفتوحة السابقة، ثم المتابعة.
  // يتم هذا قبل validateCart عمداً: حجز المستخدم نفسه يُحتسب مخزوناً محجوزاً، فلو تحققنا أولاً
  // لرُفضت سلته هو عند إعادة التحميل إذا كان حجزه يستهلك آخر الكمية.
  let checkoutKey: string | undefined;
  if (gateway === "stripe") {
    checkoutKey = buildCheckoutKey({
      userId,
      items: input.items,
      addressId: input.addressId,
      country,
      couponCode: input.couponCode,
      vatNumber: input.vatNumber,
    });
    const resumed = await resumeOpenCheckout(userId, checkoutKey);
    if (resumed) return resumed;
    await supersedeOpenCheckouts(userId);
  }

  // 3) مصدر الحقيقة الوحيد للسعر والمخزون: التحقق الخادمي من السلة (لا نثق بأي سعر قادم من الواجهة)
  // validateCart تتوقع كائناً { items: [...] } وليس مصفوفة مباشرة
  const validatedCart = await validateCart({ items: input.items });

  // الخاصية الصحيحة هي "valid" (وليست hasBlockingIssues التي لا وجود لها في CartValidationResult)
  if (!validatedCart.valid) {
    throw new ApiError("CART_INVALID", "بعض عناصر السلة غير متوفرة أو تغيرت أسعارها، يرجى تحديث السلة", 409);
  }

  // كل الحسابات الوسيطة (subtotal/discount/tax) تُحسب أولاً بالدولار لأنه عملة
  // تسعير المنتجات الأساسية في قاعدة البيانات (Product.price)، ثم تُحوَّل بالكامل
  // للعملة النهائية للطلب بدل تحويل "الإجمالي" مباشرة كرقم واحد، لتفادي أخطاء التقريب المتراكمة.
  const subtotalUsd = round2(
    validatedCart.items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  );

  const shippingRate = calculateShipping(country);

  const toOrderCurrency = (amountUsd: number) =>
    orderCurrency === "USD" ? amountUsd : convertUsdToLocal(amountUsd, orderCurrency);

  // 4) الكوبون (اختياري) — يُحسب على أساس السعر بالدولار (مصدر الحقيقة في قاعدة البيانات)
  let discountUsd = 0;
  let couponId: string | undefined;
  if (input.couponCode) {
    const couponResult = await validateCoupon({ code: input.couponCode, subtotal: subtotalUsd, userId });
    discountUsd = couponResult.discountAmount;
    couponId = couponResult.couponId;
  }

  // 6) تحويل كل الأرقام لعملة الطلب الفعلية، ثم إعادة حساب الضريبة والإجمالي فيها
  const subtotal = toOrderCurrency(subtotalUsd);
  const discount = toOrderCurrency(discountUsd);
  const shippingCost = toOrderCurrency(shippingRate.cost);
  const vatRate = vatRateFor(country);
  const tax = roundForCurrency((subtotal - discount) * vatRate, orderCurrency);
  const total = roundForCurrency(subtotal - discount + shippingCost + tax, orderCurrency);

  // 7) إنشاء الطلب (PENDING/UNPAID) مع حجز المخزون داخل Transaction واحدة
  const order = await createOrderWithStockReservation({
    userId,
    country,
    currency: orderCurrency,
    paymentMethod: gateway,
    subtotal,
    discount,
    shippingCost,
    tax,
    total,
    vatNumber: input.vatNumber,
    couponId,
    shippingAddressId,
    checkoutKey,
    items: validatedCart.items.map((item) => ({
      productId: item.productId,
      // CartItem.variantId نوعه string | null، بينما بقية الطبقات (checkoutItemSchema،
      // createOrderWithStockReservation) تتوقع string | undefined — نحوّله هنا صراحة
      variantId: item.variantId ?? undefined,
      quantity: item.quantity,
      price: toOrderCurrency(item.price),
    })),
  });

  // 8) إنشاء جلسة الدفع عبر المزوّد المناسب (Stripe أو البوابة الخليجية المحلية)
  let paymentSession: Awaited<ReturnType<typeof createPaymentSession>>;
  try {
    paymentSession = await createPaymentSession(gateway, {
      orderId: order.id,
      amountInCents:
        gateway === "stripe" ? toSmallestUnit(total, "USD") : toMinorUnits(total, orderCurrency),
      currency: gateway === "stripe" ? "usd" : orderCurrency,
      customerEmail: user.email ?? undefined,
    });
  } catch (err) {
    // فشل إنشاء جلسة الدفع (مثلاً انقطاع الاتصال بالمزوّد): نحرر الحجز فوراً بدل تركه
    // محجوزاً حتى يعمل الـ Cron بعد 60 دقيقة
    await releaseReservedStock(order.id, "تعذر إنشاء جلسة الدفع لدى المزوّد").catch((releaseErr) =>
      console.error(`[checkout] تعذر تحرير المخزون بعد فشل إنشاء الجلسة order=${order.id}`, releaseErr)
    );
    throw err;
  }

  const response: CheckoutResponse = {
    orderId: order.id,
    trackingToken: signTrackingToken(order.id),
    gateway,
    checkoutUrl: paymentSession.url,
    clientSecret: paymentSession.clientSecret,
    total,
    currency: orderCurrency,
  };
  return response;
}