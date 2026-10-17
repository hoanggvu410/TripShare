import { render, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { AuthToastBridge } from "@/modules/identity/ui/auth-toast-bridge";
import { queueAuthNotification } from "@/modules/identity/ui/notifications";

const { toastSuccess } = vi.hoisted(() => ({ toastSuccess: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/trips" }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess } }));

beforeEach(() => {
  toastSuccess.mockReset();
  window.sessionStorage.clear();
});

it("consumes only an allowlisted notification key after navigation", async () => {
  queueAuthNotification("welcome-back");
  render(<AuthToastBridge />);

  await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Welcome back."));
  expect(window.sessionStorage).toHaveLength(0);
});

it("ignores and removes a non-allowlisted notification", async () => {
  window.sessionStorage.setItem("tripshare-auth-notification", "raw-provider-error");
  render(<AuthToastBridge />);

  await waitFor(() => expect(window.sessionStorage).toHaveLength(0));
  expect(toastSuccess).not.toHaveBeenCalled();
});

it("keeps a successful action successful when session storage is unavailable", () => {
  const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Blocked", "SecurityError");
  });

  expect(() => queueAuthNotification("welcome-back")).not.toThrow();
  setItem.mockRestore();
});
