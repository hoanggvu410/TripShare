import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));

import {
  DELETE as deleteBankRoute,
  PUT as putBankRoute,
} from "@/app/api/v1/profile/bank-account/route";
import { GET as payeeRoute } from "@/app/api/v1/trips/[tripId]/settlement/payee/route";
import { createExpenseSchema } from "@/modules/expenses/domain/validation";
import { createExpense } from "@/modules/expenses/server";
import { getOwnBankAccount } from "@/modules/identity/server";
import { createTripSchema } from "@/modules/trips/domain/validation";
import { createTrip } from "@/modules/trips/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.updateMany({
    data: { sourcePublicPlanId: null, sourceAuthorId: null, sourceAuthorNameSnapshot: null },
  });
  await prisma.publicPlan.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo một người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: {
      name,
      email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`,
      emailVerified: new Date(),
    },
  });
}

/** Chuyến đi 3 người: Mai trả 300.000 cho cả nhóm, nên Linh và An mỗi người nợ Mai 100.000. */
async function fixture(currency = "VND") {
  const [mai, linh, an, outsider] = await Promise.all([
    person("Mai"),
    person("Linh"),
    person("An"),
    person("Outsider"),
  ]);
  const trip = await createTrip(
    mai.id,
    createTripSchema.parse({
      name: "VietQR",
      destination: "Da Lat",
      startDate: "2026-12-20",
      endDate: "2026-12-22",
      currency,
    }),
  );
  await prisma.tripMember.createMany({
    data: [
      { tripId: trip.id, userId: linh.id, role: "MEMBER" },
      { tripId: trip.id, userId: an.id, role: "MEMBER" },
    ],
  });
  await createExpense(
    mai.id,
    trip.id,
    createExpenseSchema.parse({
      paidBy: mai.id,
      amount: "300000",
      description: "Homestay",
      splitType: "EQUAL",
      expenseDate: "2026-12-20T12:00:00.000Z",
      splits: [mai, linh, an].map((user) => ({ userId: user.id })),
    }),
  );
  return { trip, mai, linh, an, outsider };
}

/** Gửi PUT lưu tài khoản nhận tiền với tư cách một người dùng. */
async function saveBank(userId: string, body: unknown) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return putBankRoute(
    new Request("http://localhost/api/v1/profile/bank-account", {
      method: "PUT",
      headers: { origin: getAuthEnvironment().APP_URL, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

/** Gọi GET payee với tư cách một người dùng. */
async function readPayee(userId: string, tripId: string, toUserId: string) {
  authMock.mockResolvedValue({ user: { id: userId } });
  return payeeRoute(
    new Request(`http://localhost/api/v1/trips/${tripId}/settlement/payee?toUserId=${toUserId}`),
    { params: Promise.resolve({ tripId }) },
  );
}

beforeEach(async () => {
  authMock.mockReset();
  await clean();
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("VietQR payee account", () => {
  it("saves a normalized account in the profile and removes it", async () => {
    const { mai } = await fixture();
    const saved = await saveBank(mai.id, {
      bankBin: "970436",
      accountNumber: "0011 001234567",
      accountName: "Nguyễn Thị Mai",
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({
      bankAccount: {
        bankBin: "970436",
        accountNumber: "0011001234567",
        accountName: "NGUYEN THI MAI",
      },
    });

    expect(
      (await saveBank(mai.id, { bankBin: "000000", accountNumber: "1234", accountName: "A B" }))
        .status,
    ).toBe(400);

    authMock.mockResolvedValue({ user: { id: mai.id } });
    const removed = await deleteBankRoute(
      new Request("http://localhost/api/v1/profile/bank-account", {
        method: "DELETE",
        headers: { origin: getAuthEnvironment().APP_URL },
      }),
    );
    expect(removed.status).toBe(204);
    expect(await getOwnBankAccount(mai.id)).toBeNull();
  });

  it("rejects a cross-site save", async () => {
    const { mai } = await fixture();
    authMock.mockResolvedValue({ user: { id: mai.id } });
    const response = await putBankRoute(
      new Request("http://localhost/api/v1/profile/bank-account", {
        method: "PUT",
        headers: { origin: "https://evil.example", "content-type": "application/json" },
        body: JSON.stringify({ bankBin: "970436", accountNumber: "123456", accountName: "MAI" }),
      }),
    );
    expect(response.status).toBe(403);
    expect(await getOwnBankAccount(mai.id)).toBeNull();
  });

  it("shows the account only to a member who owes the payee right now", async () => {
    const { trip, mai, linh, an, outsider } = await fixture();
    await saveBank(mai.id, {
      bankBin: "970436",
      accountNumber: "0011001234567",
      accountName: "MAI",
    });

    const owed = await readPayee(linh.id, trip.id, mai.id);
    expect(owed.status).toBe(200);
    expect(owed.headers.get("cache-control")).toBe("no-store");
    expect(await owed.json()).toEqual({
      amount: "100000",
      bankAccount: { bankBin: "970436", accountNumber: "0011001234567", accountName: "MAI" },
    });

    // Mai owes nobody, An owes Mai not Linh, an outsider is not a member.
    expect((await readPayee(mai.id, trip.id, linh.id)).status).toBe(404);
    const sideways = await readPayee(an.id, trip.id, linh.id);
    expect(sideways.status).toBe(404);
    expect((await sideways.json()).error.code).toBe("TRANSFER_NOT_FOUND");
    expect((await readPayee(outsider.id, trip.id, mai.id)).status).toBe(403);
  });

  it("returns a null account when the payee has none, and refuses non-VND trips", async () => {
    const vnd = await fixture();
    const none = await readPayee(vnd.linh.id, vnd.trip.id, vnd.mai.id);
    expect(await none.json()).toEqual({ amount: "100000", bankAccount: null });

    await clean();
    const usd = await fixture("USD");
    const response = await readPayee(usd.linh.id, usd.trip.id, usd.mai.id);
    expect(response.status).toBe(422);
    expect((await response.json()).error.code).toBe("VIETQR_VND_ONLY");
  });
});
