import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { signOut, clearOfflineData } = vi.hoisted(() => ({
  signOut: vi.fn(async () => undefined),
  clearOfflineData: vi.fn(async () => undefined),
}));
vi.mock("next-auth/react", () => ({ signOut }));
vi.mock("@/shared/offline/clear-offline-data", () => ({ clearOfflineData }));

import { SignOutButton } from "@/modules/identity/ui/account-controls";

afterEach(() => vi.clearAllMocks());

describe("SignOutButton", () => {
  it("wipes the trips saved for offline reading before it ends the session", async () => {
    const user = userEvent.setup();
    render(<SignOutButton />);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ redirectTo: "/" }));
    expect(clearOfflineData).toHaveBeenCalledTimes(1);
    expect(clearOfflineData.mock.invocationCallOrder[0]).toBeLessThan(
      signOut.mock.invocationCallOrder[0],
    );
  });
});
