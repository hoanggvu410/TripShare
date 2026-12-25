import { beforeEach, describe, expect, it, vi } from "vitest";

import { AppError } from "@/shared/http/errors";

const { auth, assertActiveUser, redirect } = vi.hoisted(() => ({
  auth: vi.fn(),
  assertActiveUser: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/modules/identity/server/auth", () => ({ auth }));
vi.mock("@/modules/identity/server/auth-service", () => ({ assertActiveUser }));
vi.mock("next/navigation", () => ({ redirect }));

import { requireCurrentUser } from "@/modules/identity/server/current-user";

beforeEach(() => {
  auth.mockReset();
  assertActiveUser.mockReset();
  redirect.mockClear();
});

describe("requireCurrentUser", () => {
  it("sends a signed-out visitor to the login page", async () => {
    auth.mockResolvedValue(null);
    await expect(requireCurrentUser()).rejects.toThrow("REDIRECT:/login");
  });

  it("returns the active user", async () => {
    auth.mockResolvedValue({ user: { id: "u1" } });
    assertActiveUser.mockResolvedValue({ id: "u1" });
    await expect(requireCurrentUser()).resolves.toEqual({ id: "u1" });
  });

  it("sends a disabled account to the login page with its reason", async () => {
    auth.mockResolvedValue({ user: { id: "u1" } });
    assertActiveUser.mockRejectedValue(
      new AppError({ code: "ACCOUNT_DISABLED", message: "off", status: 403 }),
    );
    await expect(requireCurrentUser()).rejects.toThrow("REDIRECT:/login?error=account_disabled");
  });

  it("sends a session for a user that no longer exists to the login page", async () => {
    auth.mockResolvedValue({ user: { id: "u1" } });
    assertActiveUser.mockRejectedValue(
      new AppError({ code: "AUTH_REQUIRED", message: "gone", status: 401 }),
    );
    await expect(requireCurrentUser()).rejects.toThrow("REDIRECT:/login");
    expect(redirect).toHaveBeenCalledWith("/login");
  });

  it("does not sign the person out when the database fails", async () => {
    auth.mockResolvedValue({ user: { id: "u1" } });
    const failure = new Error("Connection terminated unexpectedly");
    assertActiveUser.mockRejectedValue(failure);
    await expect(requireCurrentUser()).rejects.toBe(failure);
    expect(redirect).not.toHaveBeenCalled();
  });
});
