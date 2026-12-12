import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { preparePhoto } = vi.hoisted(() => ({ preparePhoto: vi.fn() }));
vi.mock("@/modules/trips/ui/photos/prepare-photo", () => ({ preparePhoto }));

import { ReceiptScanButton } from "@/modules/expenses/ui/receipt-scan-button";

const RESULT = {
  amount: "85000",
  receiptCurrency: "VND",
  currencyMatches: true,
  description: "Cộng Cà Phê",
  date: "2026-12-12",
  category: "Food",
};
const BLOB = new Blob(["x"], { type: "image/webp" });

/** Trả về Response JSON cho fetch giả. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Vẽ nút quét và chọn một ảnh hoá đơn. */
async function renderAndPick() {
  const onResult = vi.fn();
  const { container } = render(<ReceiptScanButton tripId="trip 1" onResult={onResult} />);
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  await userEvent.upload(input, new File(["raw"], "receipt.jpg", { type: "image/jpeg" }));
  return { onResult, input };
}

beforeEach(() => {
  preparePhoto.mockResolvedValue({ blob: BLOB, contentType: "image/webp", width: 1, height: 1 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  preparePhoto.mockReset();
});

describe("ReceiptScanButton", () => {
  it("says where the photo goes and opens the camera on phones", () => {
    const { container } = render(<ReceiptScanButton tripId="t" onResult={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Scan a receipt" });
    expect(button).toHaveAccessibleDescription(/Google Gemini.*does not keep the photo/);
    const input = container.querySelector('input[type="file"]')!;
    expect(input).toHaveAttribute("capture", "environment");
    expect(input).toHaveAttribute("accept", "image/*");
  });

  it("sends the resized photo and hands the result over", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(RESULT));
    vi.stubGlobal("fetch", fetchMock);
    const { onResult } = await renderAndPick();
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(RESULT));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/trips/trip%201/expenses/receipt-scan", {
      method: "POST",
      headers: { "content-type": "image/webp" },
      body: BLOB,
    });
    expect(screen.getByRole("status")).toHaveTextContent("Check every field before saving");
  });

  it("explains a receipt in another currency", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          json({ ...RESULT, amount: "12.50", receiptCurrency: "USD", currencyMatches: false }),
        ),
    );
    await renderAndPick();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("The receipt shows 12.50 USD."),
    );
  });

  it("shows the server's error and calls nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          json(
            { error: { code: "RECEIPT_UNREADABLE", message: "The receipt could not be read." } },
            422,
          ),
        ),
    );
    const { onResult } = await renderAndPick();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("The receipt could not be read."),
    );
    expect(onResult).not.toHaveBeenCalled();
  });

  it("does not upload a photo the browser cannot open", async () => {
    preparePhoto.mockRejectedValue(new Error("unsupported"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await renderAndPick();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("This photo could not be opened"),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
