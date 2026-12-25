import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { authMock, sendNotification } = vi.hoisted(() => ({
  authMock: vi.fn(),
  sendNotification: vi.fn(),
}));
vi.mock("@/modules/identity/server/auth", () => ({ auth: authMock }));
vi.mock("web-push", () => ({ default: { sendNotification } }));

import { GET as configRoute } from "@/app/api/v1/push/config/route";
import {
  DELETE as unsubscribeRoute,
  POST as subscribeRoute,
} from "@/app/api/v1/push/subscriptions/route";
import { TripRole } from "@/generated/prisma/client";
import { notify, sendPushNotifications } from "@/modules/identity/server";
import { prisma } from "@/shared/db";
import { getAuthEnvironment } from "@/shared/env/server";

const origin = new URL(getAuthEnvironment().APP_URL).origin;
const P256DH =
  "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM";
const saved = {
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT,
};

/** Xóa dữ liệu giữa các test. */
async function clean() {
  await prisma.itinerary.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.user.deleteMany();
}

/** Tạo người dùng thử. */
async function person(name: string) {
  return prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${crypto.randomUUID()}@example.com` },
  });
}

/** Bật cấu hình VAPID giả cho test. */
function configurePush() {
  process.env.VAPID_PUBLIC_KEY = P256DH;
  process.env.VAPID_PRIVATE_KEY = "private-key-for-tests";
  process.env.VAPID_SUBJECT = "mailto:push@example.com";
}

/** Gọi route đăng ký push với tư cách một người. */
function subscribe(userId: string, endpoint: string, locale = "en") {
  authMock.mockResolvedValue({ user: { id: userId } });
  return subscribeRoute(
    new Request(`${origin}/api/v1/push/subscriptions`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({
        endpoint,
        expirationTime: null,
        keys: { p256dh: P256DH, auth: "tBHItJI5svbpez7KI4CCXg" },
        locale,
      }),
    }),
  );
}

beforeEach(async () => {
  await clean();
  sendNotification.mockReset();
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_SUBJECT;
});
afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("web push (plan 41 L16)", () => {
  it("is off until the VAPID keys are set", async () => {
    const user = await person("Linh");
    expect(await (await configRoute()).json()).toEqual({ publicKey: null });
    const refused = await subscribe(user.id, "https://push.example/1");
    expect(refused.status).toBe(503);
    expect((await refused.json()).error.code).toBe("PUSH_NOT_CONFIGURED");

    configurePush();
    expect(await (await configRoute()).json()).toEqual({ publicKey: P256DH });
  });

  it("stores one row per device, moves it to whoever signs in there, keeps ten", async () => {
    configurePush();
    const [linh, mai] = await Promise.all([person("Linh"), person("Mai")]);
    expect((await subscribe(linh.id, "https://push.example/shared", "vi")).status).toBe(204);
    expect((await subscribe(mai.id, "https://push.example/shared")).status).toBe(204);
    const rows = await prisma.pushSubscription.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: mai.id, locale: "en" });

    for (let index = 0; index < 11; index += 1)
      await subscribe(linh.id, `https://push.example/linh-${index}`);
    const linhRows = await prisma.pushSubscription.findMany({ where: { userId: linh.id } });
    expect(linhRows).toHaveLength(10);
    expect(linhRows.map((row) => row.endpoint)).not.toContain("https://push.example/linh-0");

    // Turning off removes only the caller's own device.
    authMock.mockResolvedValue({ user: { id: linh.id } });
    const off = await unsubscribeRoute(
      new Request(`${origin}/api/v1/push/subscriptions`, {
        method: "DELETE",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ endpoint: "https://push.example/shared" }),
      }),
    );
    expect(off.status).toBe(204);
    expect(await prisma.pushSubscription.count({ where: { userId: mai.id } })).toBe(1);
  });

  it("pushes a committed notification in each device's language and drops expired devices", async () => {
    configurePush();
    const [owner, member] = await Promise.all([person("Owner"), person("Member")]);
    const trip = await prisma.trip.create({
      data: {
        name: "Đà Lạt",
        destination: "Đà Lạt",
        startDate: new Date("2027-05-01T00:00:00.000Z"),
        endDate: new Date("2027-05-03T00:00:00.000Z"),
        createdBy: owner.id,
        members: {
          create: [
            { userId: owner.id, role: TripRole.OWNER },
            { userId: member.id, role: TripRole.MEMBER },
          ],
        },
      },
    });
    await subscribe(member.id, "https://push.example/phone", "vi");
    await subscribe(member.id, "https://push.example/old-laptop", "en");
    sendNotification.mockImplementation(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint.endsWith("old-laptop"))
        throw Object.assign(new Error("Gone"), { statusCode: 410 });
      return { statusCode: 201, body: "", headers: {} };
    });

    await prisma.$transaction((transaction) =>
      notify(transaction, [
        {
          userId: member.id,
          type: "PAYMENT_REMINDER",
          tripId: trip.id,
          actorId: owner.id,
          data: { amount: "120000", currency: "VND" },
        },
      ]),
    );
    const notification = await prisma.notification.findFirstOrThrow();
    await sendPushNotifications([notification.id]);

    expect(sendNotification).toHaveBeenCalledTimes(2);
    const phone = sendNotification.mock.calls.find(
      ([subscription]) => subscription.endpoint === "https://push.example/phone",
    );
    const payload = JSON.parse(phone?.[1] as string);
    expect(payload).toMatchObject({
      title: "Đà Lạt",
      url: `/trips/${trip.id}/expenses`,
      tag: `tripshare-${notification.id}`,
    });
    expect(payload.body).toContain("120.000");
    expect(phone?.[2]).toMatchObject({
      TTL: 43_200,
      vapidDetails: {
        subject: "mailto:push@example.com",
        publicKey: P256DH,
        privateKey: "private-key-for-tests",
      },
    });
    const left = await prisma.pushSubscription.findMany();
    expect(left.map((row) => row.endpoint)).toEqual(["https://push.example/phone"]);
    expect(left[0].lastSuccessAt).not.toBeNull();

    // Already read, or never committed: nothing is pushed.
    sendNotification.mockClear();
    await prisma.notification.update({
      where: { id: notification.id },
      data: { readAt: new Date() },
    });
    await sendPushNotifications([notification.id, "missing-id"]);
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
