import { z } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ApiError } from "@/lib/api-error";
import { fail, ok } from "@/lib/api-response";
import { listPaymentMethods, startCardSetup } from "@/modules/payments/payment-methods.service";

const emptyInput = z.object({}).strict();

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new ApiError("UNAUTHORIZED", "سجّل الدخول أولاً", 401);
    return ok(await listPaymentMethods(session.user.id));
  } catch (error) { return fail(error); }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new ApiError("UNAUTHORIZED", "سجّل الدخول أولاً", 401);
    const input = emptyInput.safeParse(await req.json().catch(() => ({})));
    if (!input.success) throw new ApiError("VALIDATION_ERROR", "طلب غير صالح", 400);
    return ok(await startCardSetup(session.user.id));
  } catch (error) { return fail(error); }
}
