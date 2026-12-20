import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  validateCart: vi.fn(), calculateShipping: vi.fn(), validateCoupon: vi.fn(), assertAddressOwnership: vi.fn(),
  createOrder: vi.fn(), findOpen: vi.fn(), findReusable: vi.fn(), release: vi.fn(),
  createSession: vi.fn(), expire: vi.fn(), resolveGateway: vi.fn(), resume: vi.fn(),
}));
vi.mock("@/modules/cart/cart.service", () => ({ validateCart: m.validateCart }));
vi.mock("@/modules/shipping/shipping.service", () => ({ calculateShipping: m.calculateShipping }));
vi.mock("@/modules/coupons/coupon.service", () => ({ validateCoupon: m.validateCoupon }));
vi.mock("@/modules/addresses/address.service", () => ({ assertAddressOwnership: m.assertAddressOwnership }));
vi.mock("../checkout.repository", () => ({
  createOrderWithStockReservation: m.createOrder, findOpenPendingStripeOrders: m.findOpen,
  findReusablePendingOrder: m.findReusable, releaseReservedStock: m.release,
}));
vi.mock("@/modules/payments/payment.service", () => ({
  createPaymentSession: m.createSession, expirePaymentSession: m.expire,
  resolveGateway: m.resolveGateway, resumePaymentSession: m.resume,
}));
vi.mock("../order-tracking", () => ({ signTrackingToken: (id: string) => `tok_${id}` }));
vi.mock("@/lib/currency", () => ({ toSmallestUnit: (n: number) => Math.round(n * 100) }));
vi.mock("@/lib/gcc-currency", () => ({
  currencyForCountry: (c: string) => (c === "SA" ? "SAR" : null),
  convertUsdToLocal: (n: number) => Math.round(n * 3.75 * 100) / 100,
  toMinorUnits: (n: number) => Math.round(n * 100),
  roundForCurrency: (n: number) => Math.round(n * 100) / 100,
}));

import { createCheckout } from "../checkout.service";

const user = { id: "u1", email: "u@x.com" };
const input = (over: Record<string, unknown> = {}) => ({
  items: [{ productId: "p1", quantity: 1 }], country: "GB", addressId: "a1", ...over,
}) as any;

beforeEach(() => {
  vi.clearAllMocks();
  m.assertAddressOwnership.mockResolvedValue({ id: "a1", country: "GB" });
  m.resolveGateway.mockReturnValue("stripe");
  m.validateCart.mockResolvedValue({ valid: true, items: [{ productId: "p1", variantId: null, quantity: 1, price: 10 }] });
  m.calculateShipping.mockReturnValue({ cost: 5 });
  m.findReusable.mockResolvedValue(null);
  m.findOpen.mockResolvedValue([]);
  m.createOrder.mockResolvedValue({ id: "o_new" });
  m.createSession.mockResolvedValue({ clientSecret: "sec_new", providerRef: "cs_new" });
  m.release.mockResolvedValue(undefined);
});

describe("createCheckout — إعادة الاستخدام (Stripe)", () => {
  it("طلب مفتوح مطابق وجلسته OPEN ← نفس الطلب والـ clientSecret، بلا طلب جديد ولا validateCart", async () => {
    m.findReusable.mockResolvedValue({ id: "o_old", paymentRef: "cs_old", total: "17.00", currency: "USD" });
    m.resume.mockResolvedValue({ state: "OPEN", clientSecret: "sec_old" });
    const r = await createCheckout(input(), user);
    expect(r).toMatchObject({ orderId: "o_old", clientSecret: "sec_old", total: 17, currency: "USD", trackingToken: "tok_o_old" });
    expect(m.validateCart).not.toHaveBeenCalled();
    expect(m.createOrder).not.toHaveBeenCalled();
    expect(m.expire).not.toHaveBeenCalled();
  });

  it("الجلسة COMPLETE (دُفعت وبانتظار Webhook) ← paymentInProgress، بلا جلسة جديدة", async () => {
    m.findReusable.mockResolvedValue({ id: "o_old", paymentRef: "cs_old", total: "17.00", currency: "USD" });
    m.resume.mockResolvedValue({ state: "COMPLETE" });
    const r = await createCheckout(input(), user);
    expect(r).toMatchObject({ orderId: "o_old", paymentInProgress: true });
    expect(m.createOrder).not.toHaveBeenCalled();
    expect(m.createSession).not.toHaveBeenCalled();
  });

  it("الجلسة EXPIRED ← يحرر حجزها ثم ينشئ طلباً جديداً", async () => {
    m.findReusable.mockResolvedValue({ id: "o_old", paymentRef: "cs_old", total: "17.00", currency: "USD" });
    m.resume.mockResolvedValue({ state: "EXPIRED" });
    const r = await createCheckout(input(), user);
    expect(m.release).toHaveBeenCalledWith("o_old", expect.any(String));
    expect(m.createOrder).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ orderId: "o_new", clientSecret: "sec_new" });
  });

  it("فشل قراءة الجلسة (شبكة) ← لا ينهار، ينشئ طلباً جديداً", async () => {
    m.findReusable.mockResolvedValue({ id: "o_old", paymentRef: "cs_old", total: "17.00", currency: "USD" });
    m.resume.mockRejectedValue(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await createCheckout(input(), user);
    expect(r.orderId).toBe("o_new");
    expect(m.release).not.toHaveBeenCalledWith("o_old", expect.anything());
  });

  it("البصمة ثابتة لنفس المدخلات (بترتيب بنود مختلف) ومختلفة عند تغيّر الكمية أو العنوان", async () => {
    const keys: string[] = [];
    m.findReusable.mockImplementation(async (_u: string, k: string) => { keys.push(k); return null; });
    const a = [{ productId: "p1", quantity: 1 }, { productId: "p2", quantity: 2 }];
    await createCheckout(input({ items: a }), user);
    await createCheckout(input({ items: [...a].reverse() }), user);
    await createCheckout(input({ items: [{ productId: "p1", quantity: 2 }, { productId: "p2", quantity: 2 }] }), user);
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(m.createOrder.mock.calls[0][0].checkoutKey).toBe(keys[0]);
  });
});

describe("createCheckout — إنهاء الطلبات المفتوحة السابقة", () => {
  it("يحرر المخزون فقط عند تأكد انتهاء الجلسة، ولا يلمس غير المؤكَّد ولا الحديث بلا paymentRef", async () => {
    const now = Date.now();
    m.findOpen.mockResolvedValue([
      { id: "o_a", paymentRef: "cs_a", createdAt: new Date(now - 600_000) },
      { id: "o_b", paymentRef: "cs_b", createdAt: new Date(now - 600_000) },
      { id: "o_c", paymentRef: null, createdAt: new Date(now - 10_000) },
      { id: "o_d", paymentRef: null, createdAt: new Date(now - 900_000) },
    ]);
    m.expire.mockImplementation(async (_g: string, ref: string) => (ref === "cs_a" ? "EXPIRED" : "NOT_OPEN"));
    await createCheckout(input(), user);
    const released = m.release.mock.calls.map((c) => c[0]);
    expect(released).toContain("o_a");
    expect(released).toContain("o_d");
    expect(released).not.toContain("o_b");
    expect(released).not.toContain("o_c");
  });

  it("فشل الإنهاء لا يمنع الدفع الجديد", async () => {
    m.findOpen.mockRejectedValue(new Error("db"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await createCheckout(input(), user);
    expect(r.orderId).toBe("o_new");
  });

  it("بوابة الخليج: لا إعادة استخدام ولا إنهاء", async () => {
    m.assertAddressOwnership.mockResolvedValue({ id: "a1", country: "SA" });
    m.resolveGateway.mockReturnValue("tap");
    m.createSession.mockResolvedValue({ url: "https://tap/pay", providerRef: "ch_1" });
    const r = await createCheckout(input({ country: "SA" }), user);
    expect(m.findReusable).not.toHaveBeenCalled();
    expect(m.findOpen).not.toHaveBeenCalled();
    expect(m.createOrder.mock.calls[0][0].checkoutKey).toBeUndefined();
    expect(r).toMatchObject({ gateway: "tap", checkoutUrl: "https://tap/pay", currency: "SAR" });
  });
});

describe("createCheckout — الحسابات والأمان", () => {
  it("الإجمالي من الخادم يشمل الضريبة (GB 20%): (10) + شحن 5 + ضريبة 2 = 17، ويُمرَّر لـ Stripe بالسنت", async () => {
    const r = await createCheckout(input(), user);
    expect(r.total).toBe(17);
    expect(m.createSession).toHaveBeenCalledWith("stripe", expect.objectContaining({ amountInCents: 1700, currency: "usd", customerEmail: "u@x.com" }));
  });

  it("فشل إنشاء الجلسة ← يحرر حجز الطلب الجديد ويعيد الخطأ", async () => {
    m.createSession.mockRejectedValue(new Error("stripe down"));
    await expect(createCheckout(input(), user)).rejects.toThrow("stripe down");
    expect(m.release).toHaveBeenCalledWith("o_new", expect.any(String));
  });

  it("دولة الطلب لا تطابق دولة العنوان ← ADDRESS_COUNTRY_MISMATCH قبل أي حجز", async () => {
    await expect(createCheckout(input({ country: "KW" }), user)).rejects.toMatchObject({ code: "ADDRESS_COUNTRY_MISMATCH" });
    expect(m.createOrder).not.toHaveBeenCalled();
  });

  it("سلة غير صالحة ← CART_INVALID بلا حجز", async () => {
    m.validateCart.mockResolvedValue({ valid: false, items: [] });
    await expect(createCheckout(input(), user)).rejects.toMatchObject({ code: "CART_INVALID" });
    expect(m.createOrder).not.toHaveBeenCalled();
  });
});