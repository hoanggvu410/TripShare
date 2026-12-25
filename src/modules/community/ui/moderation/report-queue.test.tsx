import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));

import type { ReportQueueItemDto } from "@/modules/community/domain/moderation";
import { ReportQueue } from "@/modules/community/ui/moderation/report-queue";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

const planItem: ReportQueueItemDto = {
  publicPlanId: "pp1",
  planTitle: "Ba ngày ở Hội An",
  planStatus: "PUBLISHED",
  planRemoved: false,
  planAuthorName: "Lan",
  comment: null,
  photo: null,
  reportCount: 3,
  reasons: { spam: 2, misleading: 1 },
  notes: ["Quảng cáo khách sạn"],
  firstReportedAt: "2026-12-20T01:00:00.000Z",
  lastReportedAt: "2026-12-22T01:00:00.000Z",
  resolution: null,
};
const commentItem: ReportQueueItemDto = {
  ...planItem,
  comment: { id: "c1", content: "Buy followers here", authorName: "Spammer", deleted: false },
  reportCount: 1,
  reasons: { spam: 1 },
  notes: [],
};

/** Tạo phản hồi JSON giả. */
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Các thẻ báo cáo (con trực tiếp của danh sách hàng đợi). */
function cards(name = "Open"): HTMLElement[] {
  const list = screen.queryByRole("list", { name });
  return list ? (Array.from(list.children) as HTMLElement[]) : [];
}

afterEach(() => {
  vi.unstubAllGlobals();
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("ReportQueue photos (plan 41 L21)", () => {
  it("shows the reported photo and takes only it off Explore", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const photoItem: ReportQueueItemDto = {
      ...planItem,
      photo: { id: "ph1", url: "https://photos.test/ph1.webp", hidden: false },
    };
    render(<ReportQueue initial={{ status: "open", items: [photoItem, planItem] }} />);

    expect(within(cards()[0]).getByRole("img", { name: "The reported photo" })).toBeVisible();
    await user.click(within(cards()[0]).getByRole("button", { name: "Take photo off Explore" }));
    await user.click(within(cards()[0]).getByRole("button", { name: "Yes, remove" }));

    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/reports/resolve",
      expect.objectContaining({
        body: JSON.stringify({
          publicPlanId: "pp1",
          commentId: null,
          photoId: "ph1",
          action: "REMOVE",
        }),
      }),
    );
  });
});

describe("ReportQueue (plan 41 L14b)", () => {
  it("shows grouped reports with reasons, notes and the comment text", () => {
    render(<ReportQueue initial={{ status: "open", items: [planItem, commentItem] }} />);
    const items = cards();
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("3 reports")).toBeVisible();
    expect(within(items[0]).getByText("Spam × 2")).toBeVisible();
    expect(within(items[0]).getByText("Misleading × 1")).toBeVisible();
    expect(within(items[0]).getByText("“Quảng cáo khách sạn”")).toBeVisible();
    expect(within(items[0]).getByRole("link", { name: "Open the plan" })).toHaveAttribute(
      "href",
      "/plans/pp1",
    );
    expect(within(items[1]).getByText("Buy followers here")).toBeVisible();
    expect(within(items[1]).getByRole("button", { name: "Hide comment" })).toBeVisible();
  });

  it("asks before unpublishing, then closes the plan and its comment reports", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ReportQueue initial={{ status: "open", items: [planItem, commentItem] }} />);
    const first = cards()[0];

    await user.click(within(first).getByRole("button", { name: "Unpublish plan" }));
    expect(fetchMock).not.toHaveBeenCalled();
    const confirm = within(first).getByRole("alertdialog", { name: "Unpublish plan" });
    await user.click(within(confirm).getByRole("button", { name: "Yes, remove" }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/reports/resolve",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ publicPlanId: "pp1", commentId: null, action: "REMOVE" }),
      }),
    );
    await waitFor(() => expect(cards()).toHaveLength(0));
    expect(screen.getByText("No open reports. Nothing to review.")).toBeVisible();
    expect(toast.success).toHaveBeenCalledWith("Content removed and reports closed.");
  });

  it("dismisses one comment group and loads the resolved tab", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("status=resolved")
        ? json({
            status: "resolved",
            items: [
              {
                ...commentItem,
                resolution: { action: "DISMISSED", resolvedAt: "2026-12-23T01:00:00.000Z" },
              },
            ],
          })
        : new Response(null, { status: 204 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<ReportQueue initial={{ status: "open", items: [planItem, commentItem] }} />);

    await user.click(within(cards()[1]).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/reports/resolve",
      expect.objectContaining({
        body: JSON.stringify({ publicPlanId: "pp1", commentId: "c1", action: "DISMISS" }),
      }),
    );

    await user.click(screen.getByRole("button", { name: "Resolved" }));
    await waitFor(() => expect(screen.getByText(/Dismissed ·/)).toBeVisible());
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("lets an admin allow a removed plan to be shared again (L14c)", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const removedPlan: ReportQueueItemDto = {
      ...planItem,
      planStatus: "UNPUBLISHED",
      planRemoved: true,
      resolution: { action: "REMOVED", resolvedAt: "2026-12-23T01:00:00.000Z" },
    };
    render(<ReportQueue initial={{ status: "resolved", items: [removedPlan] }} />);
    const card = cards("Resolved")[0];
    expect(within(card).getByText("Blocked from sharing")).toBeVisible();

    await user.click(within(card).getByRole("button", { name: "Allow sharing again" }));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/admin/public-plans/pp1/reinstate",
      expect.objectContaining({ method: "POST" }),
    );
    await waitFor(() => expect(within(card).getByText("Unpublished")).toBeVisible());
    expect(within(card).queryByRole("button", { name: "Allow sharing again" })).toBeNull();
    expect(toast.success).toHaveBeenCalledWith("The author can share this plan again.");
  });

  it("is Vietnamese under the vi locale", () => {
    render(
      <LocaleProvider locale="vi">
        <ReportQueue initial={{ status: "open", items: [planItem] }} />
      </LocaleProvider>,
    );
    expect(screen.getByRole("button", { name: "Đang mở" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("3 báo cáo")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ngừng công khai" })).toBeVisible();
  });
});
