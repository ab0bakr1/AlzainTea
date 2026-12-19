import { prisma } from "@/lib/prisma";
import { stripe } from "@/lib/stripe";
import { ApiError } from "@/lib/api-error";
import { assertCustomerPaymentMethod, getOrCreateStripeCustomer, syncSavedPaymentMethod } from "./stripe-customer.service";

export async function listPaymentMethods(userId: string) {
  const { customerId } = await getOrCreateStripeCustomer(userId);
  const [remote, local] = await Promise.all([
    stripe.paymentMethods.list({ customer: customerId, type: "card" }),
    prisma.savedPaymentMethod.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }),
  ]);
  const localById = new Map(local.map((item) => [item.stripePaymentMethodId, item]));
  return remote.data.filter((pm) => pm.card && localById.has(pm.id)).map((pm) => ({
    id: pm.id, brand: pm.card!.brand, last4: pm.card!.last4,
    expMonth: pm.card!.exp_month, expYear: pm.card!.exp_year,
    isDefault: localById.get(pm.id)?.isDefault ?? false,
  }));
}

export async function startCardSetup(userId: string) {
  const { customerId } = await getOrCreateStripeCustomer(userId);
  const intent = await stripe.setupIntents.create({
    customer: customerId, payment_method_types: ["card"], usage: "on_session",
    metadata: { userId, purpose: "saved_card_setup" },
  });
  if (!intent.client_secret) throw new ApiError("PAYMENT_ERROR", "تعذر بدء إضافة البطاقة", 502);
  return { clientSecret: intent.client_secret };
}

export async function saveCompletedSetupIntent(userId: string, setupIntentId: string) {
  const { customerId } = await getOrCreateStripeCustomer(userId);
  const setup = await stripe.setupIntents.retrieve(setupIntentId);
  const setupCustomer = typeof setup.customer === "string" ? setup.customer : setup.customer?.id;
  if (setup.status !== "succeeded" || setupCustomer !== customerId || setup.metadata?.userId !== userId || setup.metadata?.purpose !== "saved_card_setup") {
    throw new ApiError("FORBIDDEN", "تعذر التحقق من إضافة البطاقة", 403);
  }
  const pm = typeof setup.payment_method === "string" ? setup.payment_method : setup.payment_method?.id;
  if (!pm) throw new ApiError("PAYMENT_ERROR", "لم يتم العثور على البطاقة", 409);
  await syncSavedPaymentMethod(userId, pm);
}

export async function makeDefaultPaymentMethod(userId: string, id: string) {
  const card = await prisma.savedPaymentMethod.findFirst({ where: { stripePaymentMethodId: id, userId } });
  if (!card) throw new ApiError("NOT_FOUND", "البطاقة غير موجودة", 404);
  await assertCustomerPaymentMethod(userId, id);
  await prisma.$transaction([
    prisma.savedPaymentMethod.updateMany({ where: { userId }, data: { isDefault: false } }),
    prisma.savedPaymentMethod.update({ where: { id: card.id }, data: { isDefault: true } }),
  ]);
}

export async function removePaymentMethod(userId: string, id: string) {
  const card = await prisma.savedPaymentMethod.findFirst({ where: { stripePaymentMethodId: id, userId } });
  if (!card) throw new ApiError("NOT_FOUND", "البطاقة غير موجودة", 404);
  const { customerId } = await getOrCreateStripeCustomer(userId);
  let attachedCustomer: string | null = null;
  try {
    const pm = await stripe.paymentMethods.retrieve(id);
    attachedCustomer = typeof pm.customer === "string" ? pm.customer : pm.customer?.id ?? null;
  } catch (error) {
    if ((error as { code?: string }).code !== "resource_missing") throw error;
    // The Stripe object was removed outside this app; remove its stale local metadata too.
  }
  if (attachedCustomer && attachedCustomer !== customerId) throw new ApiError("FORBIDDEN", "وسيلة الدفع لا تخص هذا الحساب", 403);
  if (attachedCustomer) await stripe.paymentMethods.detach(id);
  await prisma.savedPaymentMethod.delete({ where: { id: card.id } });
  if (card.isDefault) {
    const next = await prisma.savedPaymentMethod.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } });
    if (next) await prisma.savedPaymentMethod.update({ where: { id: next.id }, data: { isDefault: true } });
  }
}
