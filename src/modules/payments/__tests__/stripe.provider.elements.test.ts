import { describe, it, expect, vi, beforeEach } from "vitest";

const setRef = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("@/modules/checkout/checkout.repository", () => ({ setOrderPaymentRef: setRef }));
vi.mock("@/lib/stripe", () => ({
  stripe: {
    checkout: { sessions: { create: vi.fn(), retrieve: vi.fn(), list: vi.fn(), expire: vi.fn() } },
    webhooks: { constructEvent: vi.fn() },
    refunds: { create: vi.fn() },
  },
}));

async function load(mode?: string) {
  vi.resetModules();
  if (mode) process.env.STRIPE_UI_MODE = mode;
  else delete process.env.STRIPE_UI_MODE;
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  process.env.NEXTAUTH_URL = "https://shop.test";
  const { stripe } = await import("@/lib/stripe");
  const { stripeProvider } = await import("../providers/stripe.provider");
  return { stripe: stripe as any, stripeProvider };
}
const params = { orderId: "o1", amountInCents: 2500, currency: "usd", customerEmail: "a@b.c" };
beforeEach(() => vi.clearAllMocks());

describe("stripe.provider — Payment Element (STRIPE_UI_MODE=elements)", () => {
  it("ينشئ جلسة ui_mode=elements مع return_url، بلا success_url/cancel_url، ويعيد clientSecret", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.checkout.sessions.create.mockResolvedValue({ id: "cs_1", client_secret: "cs_1_secret", url: null });
    const r = await stripeProvider.createSession(params);
    const [args, opts] = stripe.checkout.sessions.create.mock.calls[0];
    expect(args.ui_mode).toBe("elements");
    expect(args.return_url).toBe("https://shop.test/checkout/success?orderId=o1&session_id={CHECKOUT_SESSION_ID}");
    expect(args.success_url).toBeUndefined();
    expect(args.cancel_url).toBeUndefined();
    expect(args.line_items[0].price_data.unit_amount).toBe(2500);
    expect(args.metadata).toEqual({ orderId: "o1" });
    expect(opts).toEqual({ idempotencyKey: "checkout-session:o1" });
    expect(r).toEqual({ clientSecret: "cs_1_secret", providerRef: "cs_1" });
    expect(setRef).toHaveBeenCalledWith("o1", "cs_1");
  });

  it("بلا client_secret ← PAYMENT_ERROR ولا يُحفظ paymentRef", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.checkout.sessions.create.mockResolvedValue({ id: "cs_2", client_secret: null });
    await expect(stripeProvider.createSession(params)).rejects.toMatchObject({ code: "PAYMENT_ERROR" });
    expect(setRef).not.toHaveBeenCalled();
  });

  it("الوضع الافتراضي يبقى hosted كما كان (success_url + url) — حل الرجوع", async () => {
    const { stripe, stripeProvider } = await load();
    stripe.checkout.sessions.create.mockResolvedValue({ id: "cs_3", url: "https://pay" });
    const r = await stripeProvider.createSession(params);
    const args = stripe.checkout.sessions.create.mock.calls[0][0];
    expect(args.ui_mode).toBeUndefined();
    expect(args.success_url).toContain("/checkout/success?orderId=o1");
    expect(args.cancel_url).toContain("/checkout/cancel?orderId=o1");
    expect(r).toEqual({ url: "https://pay", providerRef: "cs_3" });
  });
});

describe("stripe.provider — resumeSession / expireSession", () => {
  it("open ← OPEN مع clientSecret، complete ← COMPLETE، expired ← EXPIRED", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.checkout.sessions.retrieve.mockResolvedValueOnce({ status: "open", client_secret: "sec", url: null });
    expect(await stripeProvider.resumeSession!("cs_1")).toEqual({ state: "OPEN", clientSecret: "sec", url: undefined });
    stripe.checkout.sessions.retrieve.mockResolvedValueOnce({ status: "complete" });
    expect(await stripeProvider.resumeSession!("cs_1")).toEqual({ state: "COMPLETE" });
    stripe.checkout.sessions.retrieve.mockResolvedValueOnce({ status: "expired" });
    expect(await stripeProvider.resumeSession!("cs_1")).toEqual({ state: "EXPIRED" });
  });

  it("expireSession: نجاح ← EXPIRED", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.checkout.sessions.expire.mockResolvedValue({});
    expect(await stripeProvider.expireSession!("cs_1")).toBe("EXPIRED");
  });

  it("expireSession: فشل لأن الجلسة دُفعت ← NOT_OPEN (لا يُحرَّر مخزونها)", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.checkout.sessions.expire.mockRejectedValue(new Error("not open"));
    stripe.checkout.sessions.retrieve.mockResolvedValue({ status: "complete" });
    expect(await stripeProvider.expireSession!("cs_1")).toBe("NOT_OPEN");
  });

  it("expireSession: فشل الشبكة كلياً ← NOT_OPEN (تحفّظ، لا تحرير)", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.checkout.sessions.expire.mockRejectedValue(new Error("network"));
    stripe.checkout.sessions.retrieve.mockRejectedValue(new Error("network"));
    expect(await stripeProvider.expireSession!("cs_1")).toBe("NOT_OPEN");
  });

  it("expireSession: انتهت أصلاً ← EXPIRED", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.checkout.sessions.expire.mockRejectedValue(new Error("not open"));
    stripe.checkout.sessions.retrieve.mockResolvedValue({ status: "expired" });
    expect(await stripeProvider.expireSession!("cs_1")).toBe("EXPIRED");
  });
});

describe("stripe.provider — أحداث الدفع غير المتزامن", () => {
  const h = () => new Headers({ "stripe-signature": "t=1,v1=x" });
  it("async_payment_succeeded ← PAID، async_payment_failed ← FAILED", async () => {
    const { stripe, stripeProvider } = await load("elements");
    stripe.webhooks.constructEvent.mockReturnValueOnce({
      id: "e1", type: "checkout.session.async_payment_succeeded",
      data: { object: { id: "cs_1", payment_status: "paid", amount_total: 100, currency: "usd", metadata: { orderId: "o1" } } },
    });
    expect(stripeProvider.verifyWebhook("{}", h())).toMatchObject({ type: "PAID", orderId: "o1", providerRef: "cs_1" });
    stripe.webhooks.constructEvent.mockReturnValueOnce({
      id: "e2", type: "checkout.session.async_payment_failed",
      data: { object: { id: "cs_1", metadata: { orderId: "o1" } } },
    });
    expect(stripeProvider.verifyWebhook("{}", h())).toMatchObject({ type: "FAILED", orderId: "o1" });
  });
});