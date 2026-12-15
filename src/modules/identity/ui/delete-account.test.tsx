import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { signOut, clearOfflineData } = vi.hoisted(() => ({
  signOut: vi.fn(async () => undefined),
  clearOfflineData: vi.fn(async () => undefined),
}));
vi.mock("next-auth/react", () => ({ signOut }));
vi.mock("@/shared/offline/clear-offline-data", () => ({ clearOfflineData }));

import { DeleteAccount } from "@/modules/identity/ui/delete-account";

const preview = {
  deletedTrips: ["Solo"],
  transferredTrips: [{ name: "Shared", newOwnerName: "Mai" }],
  leftTripCount: 2,
  publishedPlanCount: 1,
};

afterEach(() => {
  vi.unstubAllGlobals();
  signOut.mockClear();
  clearOfflineData.mockClear();
});

/** Mở hộp thoại xóa tài khoản. */
async function open() {
  const user = userEvent.setup();
  render(<DeleteAccount email="linh@example.com" preview={preview} />);
  await user.click(screen.getByRole("button", { name: "Delete my account" }));
  return { user, dialog: screen.getByRole("dialog", { name: "Delete your account?" }) };
}

describe("DeleteAccount", () => {
  it("lists what happens and needs the email before deleting", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await open();

    expect(within(dialog).getByText("Deleted with everything in them: Solo.")).toBeVisible();
    expect(within(dialog).getByText("Shared: Mai becomes the owner.")).toBeVisible();
    expect(within(dialog).getByText(/You leave 2 trips/)).toBeVisible();
    expect(within(dialog).getByText("1 public plan is taken off Explore.")).toBeVisible();
    const confirm = within(dialog).getByRole("button", { name: "Delete account forever" });
    expect(confirm).toBeDisabled();

    await user.type(
      within(dialog).getByRole("textbox", { name: "Type linh@example.com to confirm" }),
      "Linh@Example.com",
    );
    await user.click(confirm);

    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ redirectTo: "/" }));
    // Plan 40 K4: the trips saved for offline reading are wiped before the session ends.
    expect(clearOfflineData).toHaveBeenCalledTimes(1);
    expect(clearOfflineData.mock.invocationCallOrder[0]).toBeLessThan(
      signOut.mock.invocationCallOrder[0],
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/profile", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmEmail: "Linh@Example.com" }),
    });
  });

  it("shows an error and stays signed in when the server refuses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: { code: "CONFIRMATION_MISMATCH", message: "x" } }, { status: 422 }),
      ),
    );
    const { user, dialog } = await open();
    await user.type(within(dialog).getByRole("textbox"), "linh@example.com");
    await user.click(within(dialog).getByRole("button", { name: "Delete account forever" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "The email does not match this account.",
    );
    expect(signOut).not.toHaveBeenCalled();
    expect(clearOfflineData).not.toHaveBeenCalled();
  });
});
