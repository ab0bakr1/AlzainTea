import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { ApiError } from "@/lib/api-error";

export async function getOrCreateStripeCustomer(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new ApiError("UNAUTHORIZED", "يجب تسجيل الدخول", 401);
  if (user.stripeCustomerId) {
    const customer = await stripe.customers.retrieve(user.stripeCustomerId);
    if (customer.deleted || customer.metadata.userId !== userId) {
      throw new ApiError("PAYMENT_ERROR", "تعذر التحقق من حساب الدفع", 409);
    }
    return { user, customerId: customer.id };
  }

  const customer = await stripe.customers.create(
    { email: user.email, name: user.name, metadata: { userId } },
    { idempotencyKey: `customer:${userId}` }
  );
  try {
    await prisma.user.update({ where: { id: userId }, data: { stripeCustomerId: customer.id } });
    return { user, customerId: customer.id };
  } catch (error) {
    const winner = await prisma.user.findUnique({ where: { id: userId } });
    if (winner?.stripeCustomerId) {
      await stripe.customers.del(customer.id).catch(() => undefined);
      const existing = await stripe.customers.retrieve(winner.stripeCustomerId);
      if (!existing.deleted && existing.metadata.userId === userId) {
        return { user: winner, customerId: existing.id };
      }
    }
    throw error;
  }
}

export async function assertCustomerPaymentMethod(userId: string, paymentMethodId: string) {
  const { customerId } = await getOrCreateStripeCustomer(userId);
  const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
  const attachedCustomer = typeof pm.customer === "string" ? pm.customer : pm.customer?.id;
  if (attachedCustomer !== customerId) throw new ApiError("FORBIDDEN", "وسيلة الدفع غير مرتبطة بحسابك", 403);
  return { customerId, pm };
}

export async function syncSavedPaymentMethod(userId: string, paymentMethodId: string) {
  const { customerId } = await getOrCreateStripeCustomer(userId);
  const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
  const attachedCustomer = typeof pm.customer === "string" ? pm.customer : pm.customer?.id;
  if (attachedCustomer !== customerId || pm.type !== "card" || !pm.card) {
    throw new ApiError("FORBIDDEN", "وسيلة الدفع لا تخص هذا الحساب", 403);
  }
  return prisma.savedPaymentMethod.upsert({
    where: { stripePaymentMethodId: pm.id },
    create: {
      userId, stripePaymentMethodId: pm.id, brand: pm.card.brand,
      last4: pm.card.last4, expMonth: pm.card.exp_month, expYear: pm.card.exp_year,
      isDefault: (await prisma.savedPaymentMethod.count({ where: { userId } })) === 0,
    },
    update: { userId, brand: pm.card.brand, last4: pm.card.last4, expMonth: pm.card.exp_month, expYear: pm.card.exp_year },
  });
}
