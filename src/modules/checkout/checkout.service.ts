import { ApiError } from "@/lib/api-error";
import { toSmallestUnit } from "@/lib/currency";
import { currencyForCountry, convertUsdToLocal, toMinorUnits, roundForCurrency } from "@/lib/gcc-currency";
import { validateCart } from "@/modules/cart/cart.service";
import { calculateShipping } from "@/modules/shipping/shipping.service";
import { validateCoupon } from "@/modules/coupons/coupon.service";
import { assertAddressOwnership } from "@/modules/addresses/address.service";
import { createOrderWithStockReservation, findReusablePendingOrder, setOrderPaymentRef } from "./checkout.repository";
import { CreateCheckoutSessionInput } from "./checkout.validators";
import { createPaymentSession, resolveGateway } from "@/modules/payments/payment.service";
import { signTrackingToken } from "./order-tracking";
import { assertCustomerPaymentMethod, getOrCreateStripeCustomer } from "@/modules/payments/stripe-customer.service";
import { stripe } from "@/lib/stripe";


// نسب ضريبة القيمة المضافة الأساسية حسب الدولة.
// TODO: نقلها لاحقاً إلى إعدادات قابلة للتعديل من لوحة تحكم الإدارة بدل تثبيتها في الكود.
const VAT_RATES: Record<string, number> = {
  SA: 0.15,
  AE: 0.05,
  OM: 0.05,
  BH: 0.1,
  QA: 0,
  KW: 0,
  US: 0,
  GB: 0.2,
};

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export async function createCheckout(input: CreateCheckoutSessionInput, userId?: string) {
  if (!userId) throw new ApiError("UNAUTHORIZED", "يجب تسجيل الدخول لإتمام الشراء", 401);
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
  const shippingRate = calculateShipping(input.country);

  // 3) بوابة الدفع: خليجية (Tap أو Moyasar حسب PAYMENT_PROVIDER في .env) لدول الخليج،
  // أو Stripe لبقية الدول. لم يعد هناك أي قيد على دول الخليج بعد تفعيل هذه المرحلة.
  const gateway = resolveGateway(input.country);
  const orderCurrency = gateway === "stripe" ? "USD" : currencyForCountry(input.country);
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

  // 5) عنوان الشحن: عنوان محفوظ لمستخدم مسجل، أو بيانات زائر
  let shippingAddressId: string | undefined;
  if (input.addressId) {
    if (!userId) throw new ApiError("UNAUTHORIZED", "يجب تسجيل الدخول لاستخدام عنوان محفوظ", 401);
    const address = await assertAddressOwnership(userId, input.addressId);
    shippingAddressId = address.id;
  } else {
    throw new ApiError("VALIDATION_ERROR", "يجب اختيار عنوان شحن محفوظ", 400);
  }

  // 6) تحويل كل الأرقام لعملة الطلب الفعلية، ثم إعادة حساب الضريبة والإجمالي فيها
  const subtotal = toOrderCurrency(subtotalUsd);
  const discount = toOrderCurrency(discountUsd);
  const shippingCost = toOrderCurrency(shippingRate.cost);
  const vatRate = VAT_RATES[input.country] ?? 0;
  const tax = roundForCurrency((subtotal - discount) * vatRate, orderCurrency);
  const total = roundForCurrency(subtotal - discount + shippingCost + tax, orderCurrency);

  // 7) إنشاء الطلب (PENDING/UNPAID) مع حجز المخزون داخل Transaction واحدة
  const orderData = {
    userId,
    guestEmail: undefined,
    country: input.country,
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
  };
  const order = (gateway === "stripe" ? await findReusablePendingOrder(orderData) : null) ?? await createOrderWithStockReservation(orderData);

  // 8) إنشاء جلسة الدفع عبر المزوّد المناسب (Stripe أو البوابة الخليجية المحلية)
  if (gateway === "stripe") {
    const { customerId } = await getOrCreateStripeCustomer(userId);
    if (input.savedPaymentMethodId) {
      await assertCustomerPaymentMethod(userId, input.savedPaymentMethodId);
      const { prisma } = await import("@/lib/prisma");
      const owned = await prisma.savedPaymentMethod.findFirst({
        where: { userId, stripePaymentMethodId: input.savedPaymentMethodId },
      });
      if (!owned) throw new ApiError("FORBIDDEN", "وسيلة الدفع غير محفوظة في حسابك", 403);
    }
    let intent;
    if (order.paymentRef?.startsWith("pi_")) {
      const previous = await stripe.paymentIntents.retrieve(order.paymentRef).then((pi) => {
          const piCustomer = typeof pi.customer === "string" ? pi.customer : pi.customer?.id;
          if (pi.metadata.orderId !== order.id || piCustomer !== customerId || pi.amount !== toSmallestUnit(total, "USD") || pi.currency !== "usd") {
            throw new ApiError("PAYMENT_ERROR", "تعذر التحقق من محاولة الدفع السابقة", 409);
          }
          return pi;
        });
      if (previous.status === "succeeded" || previous.status === "processing") {
        throw new ApiError("PAYMENT_PENDING", "عملية الدفع قيد التحقق. حدّث الصفحة بعد لحظات.", 409);
      }
      if (previous.status === "requires_payment_method" || previous.status === "requires_confirmation") {
        intent = await stripe.paymentIntents.update(previous.id, {
          payment_method: input.savedPaymentMethodId ?? "",
          setup_future_usage: input.savePaymentMethod && !input.savedPaymentMethodId ? "on_session" : "",
          metadata: { ...previous.metadata, savePaymentMethod: String(input.savePaymentMethod && !input.savedPaymentMethodId), savedPaymentMethodId: input.savedPaymentMethodId ?? "" },
        });
      } else {
        throw new ApiError("PAYMENT_ERROR", "تعذر إعادة استخدام محاولة الدفع السابقة", 409);
      }
    } else {
      intent = await stripe.paymentIntents.create({
      amount: toSmallestUnit(total, "USD"), currency: "usd", customer: customerId,
      ...(input.savedPaymentMethodId ? { payment_method: input.savedPaymentMethodId } : {}),
      ...(input.savePaymentMethod && !input.savedPaymentMethodId ? { setup_future_usage: "on_session" as const } : {}),
      payment_method_types: ["card"],
      metadata: { orderId: order.id, userId, savePaymentMethod: String(input.savePaymentMethod && !input.savedPaymentMethodId), savedPaymentMethodId: input.savedPaymentMethodId ?? "" },
      }, { idempotencyKey: `order-payment:${order.id}` });
    }
    await setOrderPaymentRef(order.id, intent.id);
    if (!intent.client_secret) throw new ApiError("PAYMENT_ERROR", "تعذر بدء الدفع", 502);
    return { orderId: order.id, clientSecret: intent.client_secret, gateway: "stripe", trackingToken: signTrackingToken(order.id) };
  }

  const paymentSession = await createPaymentSession(gateway, {
    orderId: order.id,
    amountInCents: toMinorUnits(total, orderCurrency),
    currency: orderCurrency,
  });

  return {
    orderId: order.id,
    checkoutUrl: paymentSession.url,
    trackingToken: signTrackingToken(order.id),
    gateway,
  };
}
