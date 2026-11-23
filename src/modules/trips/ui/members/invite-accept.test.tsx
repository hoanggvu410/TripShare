import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

import { InviteAccept } from "@/modules/trips/ui/members/invite-accept";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("InviteAccept", () => {
  it("shows the MEMBER_REMOVED message from the server and stays on the page (plan 37 H-D6)", async () => {
    const message = "You were removed from this trip. Ask the owner for a new invite link.";
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({ error: { code: "MEMBER_REMOVED", message } }, { status: 403 }),
      ),
    );
    const user = userEvent.setup();
    render(<InviteAccept token="old-token" email="mai@example.com" />);

    await user.click(screen.getByRole("button", { name: "Join trip" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Join trip" })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });
});
