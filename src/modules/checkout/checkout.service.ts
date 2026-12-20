import { ApiError } from "@/lib/api-error";
import { toSmallestUnit } from "@/lib/currency";
import { currencyForCountry, convertUsdToLocal, toMinorUnits, roundForCurrency } from "@/lib/gcc-currency";
import { validateCart } from "@/modules/cart/cart.service";
import { calculateShipping } from "@/modules/shipping/shipping.service";
import { validateCoupon } from "@/modules/coupons/coupon.service";
import { assertAddressOwnership } from "@/modules/addresses/address.service";
import { createOrderWithStockReservation, releaseReservedStock } from "./checkout.repository";
import { CreateCheckoutSessionInput } from "./checkout.validators";
import { createPaymentSession, resolveGateway } from "@/modules/payments/payment.service";
import { signTrackingToken } from "./order-tracking";
import { vatRateFor } from "@/lib/vat";


function round2(value: number) {
  return Math.round(value * 100) / 100;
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

  // 1) مصدر الحقيقة الوحيد للسعر والمخزون: التحقق الخادمي من السلة (لا نثق بأي سعر قادم من الواجهة)
  // validateCart تتوقع كائناً { items: [...] } وليس مصفوفة مباشرة
  const validatedCart = await validateCart({ items: input.items });

  // الخاصية الصحيحة هي "valid" (وليست hasBlockingIssues التي لا وجود لها في CartValidationResult)
  if (!validatedCart.valid) {
    throw new ApiError("CART_INVALID", "بعض عناصر السلة غير متوفرة أو تغيرت أسعارها، يرجى تحديث السلة", 409);
  }

  // كل الحسابات الوسيطة (subtotal/discount/tax) تُحسب أولاً بالدولار لأنه عملة
  // تسعير المنتجات الأساسية في قاعدة البيانات (Product.price)، ثم تُحوَّل بالكامل
  // للعملة النهائية للطلب في الخطوة 6 بدل تحويل "الإجمالي" مباشرة كرقم واحد،
  // لتفادي أخطاء التقريب المتراكمة.
  const subtotalUsd = round2(
    validatedCart.items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  );

  // 2) الشحن
  const shippingRate = calculateShipping(country);

  // 3) بوابة الدفع: خليجية (Tap أو Moyasar حسب PAYMENT_PROVIDER في .env) لدول الخليج،
  // أو Stripe لبقية الدول. لم يعد هناك أي قيد على دول الخليج بعد تفعيل هذه المرحلة.
  const gateway = resolveGateway(country);
  const orderCurrency = gateway === "stripe" ? "USD" : currencyForCountry(country);
  if (!orderCurrency) {
    // احتياطي دفاعي فقط: لا يجب أن يحدث طالما resolveGateway وcurrencyForCountry
    // متوافقتان على نفس قائمة دول الخليج المدعومة.
    throw new ApiError("VALIDATION_ERROR", "تعذر تحديد عملة الدفع لهذه الدولة", 400);
  }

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

  return {
    orderId: order.id,
    checkoutUrl: paymentSession.url,
    trackingToken: signTrackingToken(order.id),
  };
}
