import { after, NextRequest, NextResponse } from "next/server";
import { fail } from "@/lib/api-response";
import { handlePaymentEvent, verifyWebhookOrReject } from "@/modules/payments/webhook.service";
import { sendOrderConfirmationEmail } from "@/modules/notifications/notification.service";

/**
 * نقطة استقبال أحداث Stripe. المنطق كله في webhook.service (مشترك مع البوابة المحلية).
 * أحداث Stripe المطلوب تسجيلها في اللوحة: checkout.session.completed و checkout.session.expired
 * (ويُفضَّل charge.refunded لرصد الاستردادات التي تبدأ من لوحة Stripe).
 * أي خطأ غير متوقع يُعاد 500 عبر fail() فيعيد Stripe المحاولة تلقائياً.
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text(); // الجسم الخام ضروري لحساب التوقيع
    const event = verifyWebhookOrReject("stripe", rawBody, req.headers);
    const stripeEvent = event.raw as { type?: string; data?: { object?: { payment_method?: string | { id: string } | null; metadata?: { userId?: string; savePaymentMethod?: string; purpose?: string } } } };
    const object = stripeEvent.data?.object;
    const userId = object?.metadata?.userId;
    const pm = typeof object?.payment_method === "string" ? object.payment_method : object?.payment_method?.id;
    if ((stripeEvent.type === "setup_intent.succeeded" && object?.metadata?.purpose === "saved_card_setup") ||
        (stripeEvent.type === "payment_intent.succeeded" && object?.metadata?.savePaymentMethod === "true")) {
      if (userId && pm) {
        try { const { syncSavedPaymentMethod } = await import("@/modules/payments/stripe-customer.service"); await syncSavedPaymentMethod(userId, pm); }
        catch (error) {
          if (stripeEvent.type === "setup_intent.succeeded") throw error;
          // Do not block a verified successful charge because card metadata could not sync.
          console.error("[stripe] saved card sync failed after payment", error);
        }
      }
    }
    const result = await handlePaymentEvent("stripe", "Stripe", event);

    const emailOrderId = result.confirmationEmailOrderId;
    if (emailOrderId) {
      // يُنفَّذ بعد إرجاع الرد؛ لا يرمي أخطاء ولا يتكرر (حجز ذري في notification.service)
      after(() => sendOrderConfirmationEmail(emailOrderId));
    }

    return NextResponse.json({ success: true, received: true });
  } catch (error) {
    return fail(error);
  }
}
