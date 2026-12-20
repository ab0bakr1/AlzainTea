import { z } from "zod";
import { SUPPORTED_COUNTRIES } from "@/lib/shipping-rates";

export const checkoutItemSchema = z.object({
  productId: z.string().cuid(),
  variantId: z.string().cuid().optional(),
  quantity: z.number().int().positive(),
});

export const createCheckoutSessionSchema = z
  .object({
    items: z.array(checkoutItemSchema).min(1, "السلة فارغة"),
    // Zod 4: errorMap أُزيل نهائياً من z.enum() — استُبدل بمعامل error الموحّد
    country: z.enum(SUPPORTED_COUNTRIES as [string, ...string[]], {
      error: "الدولة المحددة غير مدعومة",
    }),
    // الشراء يتطلب حساباً: عنوان محفوظ مملوك للمستخدم إلزامي (يُتحقق من ملكيته في الخدمة)
    addressId: z.string({ error: "يجب اختيار عنوان شحن" }).cuid("معرّف العنوان غير صالح"),
    couponCode: z.string().trim().optional(),
    vatNumber: z.string().trim().optional(),
  });

export type CreateCheckoutSessionInput = z.infer<typeof createCheckoutSessionSchema>;
