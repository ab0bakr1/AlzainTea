import { z } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ApiError } from "@/lib/api-error";
import { fail, ok } from "@/lib/api-response";
import { saveCompletedSetupIntent } from "@/modules/payments/payment-methods.service";

const setupSchema = z.object({ setupIntentId: z.string().startsWith("seti_") });

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new ApiError("UNAUTHORIZED", "سجّل الدخول أولاً", 401);
    const parsed = setupSchema.safeParse(await req.json());
    if (!parsed.success) throw new ApiError("VALIDATION_ERROR", "معرّف إعداد البطاقة غير صالح", 400);
    await saveCompletedSetupIntent(session.user.id, parsed.data.setupIntentId);
    return ok({ success: true });
  } catch (error) { return fail(error); }
}
