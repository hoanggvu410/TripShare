import { NextResponse } from "next/server";

import { bankAccountSchema } from "@/modules/identity/domain/bank-account";
import { saveOwnBankAccount } from "@/modules/identity/server";
import { assertSameOrigin, requireApiUser } from "@/modules/identity/session";
import { errorResponse, parseJsonBody } from "@/shared/http/route";

/** API PUT /api/v1/profile/bank-account: lưu tài khoản nhận tiền VietQR của mình. */
export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const [user, input] = await Promise.all([
      requireApiUser(),
      parseJsonBody(request, bankAccountSchema),
    ]);
    return NextResponse.json({ bankAccount: await saveOwnBankAccount(user.id, input) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** API DELETE /api/v1/profile/bank-account: xóa tài khoản nhận tiền của mình. */
export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser();
    await saveOwnBankAccount(user.id, null);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
