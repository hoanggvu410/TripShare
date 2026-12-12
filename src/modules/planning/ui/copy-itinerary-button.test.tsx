import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CopyItineraryButton } from "@/modules/planning/ui/copy-itinerary-button";

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Thay bộ nhớ tạm của trình duyệt bằng bản giả. */
function stubClipboard(clipboard: Partial<Clipboard>) {
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
}

describe("CopyItineraryButton", () => {
  it("copies the text with writeText where ClipboardItem is missing", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("ClipboardItem", undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard({ writeText });
    const fetchMock = vi.fn().mockResolvedValue(new Response("Đà Lạt\n"));
    vi.stubGlobal("fetch", fetchMock);
    render(<CopyItineraryButton tripId="trip 1" />);

    await user.click(screen.getByRole("button", { name: "Copy as text" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Itinerary copied."));
    expect(writeText).toHaveBeenCalledWith("Đà Lạt\n");
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip%201/itinerary-text?lang=en", {
      cache: "no-store",
    });
  });

  it("hands a promise to ClipboardItem where it exists (Safari)", async () => {
    const user = userEvent.setup();
    const items: Array<Record<string, Promise<Blob>>> = [];
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(data: Record<string, Promise<Blob>>) {
          items.push(data);
        }
      },
    );
    const write = vi.fn().mockResolvedValue(undefined);
    stubClipboard({ write });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Huế\n")));
    render(<CopyItineraryButton tripId="t" />);

    await user.click(screen.getByRole("button", { name: "Copy as text" }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect(await (await items[0]["text/plain"]).text()).toBe("Huế\n");
  });

  it("says so when the request fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("ClipboardItem", undefined);
    stubClipboard({ writeText: vi.fn() });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("no", { status: 403 })));
    render(<CopyItineraryButton tripId="t" />);

    await user.click(screen.getByRole("button", { name: "Copy as text" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Could not copy the itinerary."),
    );
  });
});
