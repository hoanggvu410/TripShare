import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encode } from "uqr";

import { InviteQrCode } from "@/modules/trips/ui/members/invite-qr";
import { qrPath } from "@/shared/ui/qr-code";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("qrPath", () => {
  it("draws one 1×1 square per dark module and nothing for light ones", () => {
    expect(
      qrPath([
        [true, false],
        [false, true],
      ]),
    ).toBe("M0 0h1v1h-1zM1 1h1v1h-1z");
  });
});

describe("InviteQrCode", () => {
  const url = "https://www.tripshare.tech/invites/accept?token=abc123";
  const props = { url, label: "QR code", hint: "Scan it", downloadLabel: "Download QR code" };

  it("renders the invite URL as a QR image with a 4-module quiet zone", () => {
    render(<InviteQrCode {...props} />);
    const image = screen.getByRole("img", { name: "QR code" });
    const expected = encode(url, { ecc: "M", border: 4 });
    expect(image).toHaveAttribute("viewBox", `0 0 ${expected.size} ${expected.size}`);
    expect(image.querySelector("path")).toHaveAttribute("d", qrPath(expected.data));
    // The quiet zone stays light so cameras can find the finder patterns.
    expect(expected.data[0].every((dark) => !dark)).toBe(true);
    expect(expected.data[4][4]).toBe(true);
    expect(screen.getByText("Scan it")).toBeInTheDocument();
  });

  it("downloads a PNG of the code", async () => {
    const fillRect = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect,
      fillStyle: "",
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,x");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<InviteQrCode {...props} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Download QR code" }));

    expect(click).toHaveBeenCalledTimes(1);
    const anchor = click.mock.contexts[0] as HTMLAnchorElement;
    expect(anchor.download).toBe("tripshare-invite-qr.png");
    expect(anchor.href).toBe("data:image/png;base64,x");
    expect(fillRect).toHaveBeenCalled();
  });
});
