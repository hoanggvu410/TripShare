import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SaveButton } from "@/modules/community/ui/engagement/save-button";

afterEach(() => vi.unstubAllGlobals());

describe("SaveButton", () => {
  it("loads the viewer's state, then saves and unsaves", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ saved: false }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ saved: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ saved: false }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<SaveButton publicPlanId="p 1" signInHref="/login" signedIn />);

    const button = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(await screen.findByRole("button", { name: "Saved" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/public-plans/p%201/save", {
      method: "PUT",
    });
    await user.click(screen.getByRole("button", { name: "Saved" }));
    expect(await screen.findByRole("button", { name: "Save" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(fetchMock).toHaveBeenNthCalledWith(3, "/api/v1/public-plans/p%201/save", {
      method: "DELETE",
    });
  });

  it("links a signed-out visitor to sign in and asks the server nothing", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(
      <SaveButton
        publicPlanId="p1"
        signInHref="/login?callbackUrl=%2Fplans%2Fp1"
        signedIn={false}
      />,
    );
    expect(screen.getByRole("link", { name: /sign in to save/i })).toHaveAttribute(
      "href",
      "/login?callbackUrl=%2Fplans%2Fp1",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
