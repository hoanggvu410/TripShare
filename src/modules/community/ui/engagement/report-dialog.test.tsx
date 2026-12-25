import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));

import { ReportDialog } from "@/modules/community/ui/engagement/report-dialog";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

afterEach(() => {
  vi.unstubAllGlobals();
  toast.success.mockReset();
});

describe("ReportDialog", () => {
  it("sends a comment report with its reason and note", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ reported: true }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<ReportDialog publicPlanId="p 1" commentId="c1" compact />);

    await user.click(screen.getByRole("button", { name: "Report this comment" }));
    await user.click(screen.getByRole("radio", { name: "Offensive or hateful" }));
    await user.type(screen.getByLabelText("Details (optional)"), "Insults");
    await user.click(screen.getByRole("button", { name: "Send report" }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/public-plans/p%201/reports",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ commentId: "c1", reason: "offensive", note: "Insults" }),
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Thanks. We received your report.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reports one photo of a plan by its public address (plan 41 L21)", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ reported: true }), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const photos = [
      { url: "https://photos.test/a.webp", caption: "Lanterns" },
      { url: "https://photos.test/b.webp", caption: null },
    ];
    render(<ReportDialog publicPlanId="p1" photos={photos} />);

    await user.click(screen.getByRole("button", { name: "Report this plan" }));
    const about = screen.getByRole("combobox", { name: "What are you reporting?" });
    expect(about).toHaveDisplayValue("The whole plan");
    expect(screen.getByRole("option", { name: "Photo 1: Lanterns" })).toBeInTheDocument();
    await user.selectOptions(about, "Photo 2");
    await user.click(screen.getByRole("button", { name: "Send report" }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/public-plans/p1/reports",
      expect.objectContaining({
        body: JSON.stringify({ photoUrl: photos[1]!.url, reason: "spam" }),
      }),
    );
  });

  it("keeps the dialog open with a Vietnamese error when refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { code: "CANNOT_REPORT_OWN", message: "own" } }), {
            status: 409,
          }),
      ),
    );
    const user = userEvent.setup();
    render(
      <LocaleProvider locale="vi">
        <ReportDialog publicPlanId="p1" />
      </LocaleProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Báo cáo plan này" }));
    await user.click(screen.getByRole("button", { name: "Gửi báo cáo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bạn không thể báo cáo nội dung của chính mình.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
