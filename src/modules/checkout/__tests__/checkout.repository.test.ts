import { describe, it, expect, vi, beforeEach } from "vitest";

// ---- نموذج ذاكرة مبسّط يحاكي دلالات التحديث الشرطي الذري ----
function makeDb() {
  const products = new Map<string, any>([
    ["p1", { id: "p1", stock: 5, reservedStock: 0, status: "ACTIVE" }],
    ["p2", { id: "p2", stock: 2, reservedStock: 0, status: "ACTIVE" }],
  ]);
  const variants = new Map<string, any>([["v1", { id: "v1", productId: "p1", stock: 2 }]]);
  const orders = new Map<string, any>();
  const usages: any[] = [];
  const coupons = new Map<string, any>([["c1", { id: "c1", usedCount: 0 }]]);
  const calls: string[] = [];
  const tx: any = {
    $executeRaw: vi.fn(async (_s: TemplateStringsArray, qty: number, id: string, qty2: number) => {
      calls.push(`raw:${id}`);
      const p = products.get(id);
      if (!p || p.status !== "ACTIVE" || p.stock - p.reservedStock < qty2) return 0;
      p.reservedStock += qty;
      return 1;
    }),
    productVariant: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        calls.push(`variant:${where.id}`);
        const v = variants.get(where.id);
        if (!v || v.productId !== where.productId || v.stock < where.stock.gte) return { count: 0 };
        v.stock -= data.stock.decrement; return { count: 1 };
      }),
    },
    order: {
      create: vi.fn(async ({ data }: any) => { const o = { id: "o_new", ...data, items: [] }; orders.set(o.id, o); return o; }),
    },
  };
  return { products, variants, usages, coupons, calls, tx, prisma: { $transaction: vi.fn((fn: any) => fn(tx)) } };
}
let db = makeDb();
vi.mock("@/lib/prisma", () => ({ get prisma() { return db.prisma; } }));

const base = { country: "US", currency: "USD", paymentMethod: "stripe", subtotal: 1, discount: 0, shippingCost: 0, tax: 0, total: 1 };
const item = (productId: string, quantity: number, variantId?: string) => ({ productId, variantId, quantity, price: 1 });

describe("createOrderWithStockReservation — حجز ذري", () => {
  beforeEach(() => { db = makeDb(); });

  it("ينجح ويزيد reservedStock عبر UPDATE شرطي واحد", async () => {
    const { createOrderWithStockReservation } = await import("../checkout.repository");
    await createOrderWithStockReservation({ ...base, userId: "u", items: [item("p1", 3)] });
    expect(db.products.get("p1").reservedStock).toBe(3);
  });

  it("كمية أكبر من المتاح ← OUT_OF_STOCK 409 ولا يُنشأ طلب", async () => {
    const { createOrderWithStockReservation } = await import("../checkout.repository");
    await expect(createOrderWithStockReservation({ ...base, items: [item("p1", 6)] })).rejects.toMatchObject({ code: "OUT_OF_STOCK", statusCode: 409 });
    expect(db.tx.order.create).not.toHaveBeenCalled();
  });

  it("متغير بمخزون غير كافٍ ← OUT_OF_STOCK، وتطابق productId مع المتغير شرط في الاستعلام", async () => {
    const { createOrderWithStockReservation } = await import("../checkout.repository");
    await expect(createOrderWithStockReservation({ ...base, items: [item("p1", 3, "v1")] })).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
    await expect(createOrderWithStockReservation({ ...base, items: [item("p2", 1, "v1")] })).rejects.toMatchObject({ code: "OUT_OF_STOCK" }); // v1 تابع لـ p1
    await createOrderWithStockReservation({ ...base, items: [item("p1", 2, "v1")] });
    expect(db.variants.get("v1").stock).toBe(0);
  });

  it("الحجز بترتيب ثابت (productId:variantId) لتفادي Deadlock", async () => {
    const { createOrderWithStockReservation } = await import("../checkout.repository");
    await createOrderWithStockReservation({ ...base, items: [item("p2", 1), item("p1", 1)] });
    expect(db.calls).toEqual(["raw:p1", "raw:p2"]);
  });

  it("لا يحجز منتجاً غير ACTIVE", async () => {
    const { createOrderWithStockReservation } = await import("../checkout.repository");
    db.products.get("p1").status = "DRAFT";
    await expect(createOrderWithStockReservation({ ...base, items: [item("p1", 1)] })).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
  });
});

describe("markOrderPaid — تسجيل استخدام الكوبون", () => {
  function fakeWithCoupon(couponId: string | null, userId: string | null) {
    const o: any = { id: "o1", status: "PENDING", paymentStatus: "UNPAID", couponId, userId, items: [{ productId: "p1", variantId: null, quantity: 1 }] };
    const usages: any[] = []; const coupon = { usedCount: 0 };
    const tx: any = {
      order: {
        updateMany: vi.fn(async ({ where, data }: any) => {
          if (o.status === where.status && o.paymentStatus === where.paymentStatus) { Object.assign(o, data); return { count: 1 }; }
          return { count: 0 };
        }),
        findUnique: vi.fn(async () => o),
      },
      product: { update: vi.fn(async () => ({})) },
      orderStatusLog: { create: vi.fn(async () => ({})) },
      couponUsage: { create: vi.fn(async ({ data }: any) => { usages.push(data); }) },
      coupon: { update: vi.fn(async ({ data }: any) => { coupon.usedCount += data.usedCount.increment; }) },
    };
    db = { ...makeDb(), prisma: { $transaction: vi.fn((fn: any) => fn(tx)) } } as any;
    return { usages, coupon, tx };
  }

  it("ثلاث تسليمات متزامنة لنفس الحدث ← استخدام كوبون واحد فقط", async () => {
    const { usages, coupon } = fakeWithCoupon("c1", "u1");
    const { markOrderPaid } = await import("../checkout.repository");
    const r = await Promise.all([markOrderPaid("o1"), markOrderPaid("o1"), markOrderPaid("o1")]);
    expect(r.filter((x) => x.outcome === "CONFIRMED")).toHaveLength(1);
    expect(usages).toEqual([{ couponId: "c1", userId: "u1" }]);
    expect(coupon.usedCount).toBe(1);
  });

  it("طلب بلا كوبون ← لا يلمس جداول الكوبون", async () => {
    const { tx } = fakeWithCoupon(null, "u1");
    const { markOrderPaid } = await import("../checkout.repository");
    await markOrderPaid("o1");
    expect(tx.couponUsage.create).not.toHaveBeenCalled();
    expect(tx.coupon.update).not.toHaveBeenCalled();
  });
});
