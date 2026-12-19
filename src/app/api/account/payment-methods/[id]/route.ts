import { z } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ApiError } from "@/lib/api-error";
import { fail, ok } from "@/lib/api-response";
import { makeDefaultPaymentMethod, removePaymentMethod } from "@/modules/payments/payment-methods.service";

type Context = { params: Promise<{ id: string }> };
const emptyInput = z.object({}).strict();

export async function PATCH(req: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new ApiError("UNAUTHORIZED", "سجّل الدخول أولاً", 401);
    const parsed = emptyInput.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) throw new ApiError("VALIDATION_ERROR", "طلب غير صالح", 400);
    const { id } = await params;
    if (!id.startsWith("pm_")) throw new ApiError("VALIDATION_ERROR", "معرّف البطاقة غير صالح", 400);
    await makeDefaultPaymentMethod(session.user.id, id);
    return ok({ success: true });
  } catch (error) { return fail(error); }
}

export async function DELETE(_req: Request, { params }: Context) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new ApiError("UNAUTHORIZED", "سجّل الدخول أولاً", 401);
    const { id } = await params;
    if (!id.startsWith("pm_")) throw new ApiError("VALIDATION_ERROR", "معرّف البطاقة غير صالح", 400);
    await removePaymentMethod(session.user.id, id);
    return ok({ success: true });
  } catch (error) { return fail(error); }
}
