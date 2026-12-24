import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PublicationManagement } from "@/modules/community/ui/publication/publication-management";
import { findEnglishLeft } from "@/modules/community/ui/i18n.fixture";
import { communityMessages } from "@/modules/community/ui/messages";
import { publicationMessages } from "@/modules/community/ui/publication/messages";
import { LocaleProvider } from "@/shared/i18n/locale-provider";
import type { PublicPlanManagementDto } from "@/modules/community/domain/dto";

const publication: PublicPlanManagementDto = {
  id: "public-plan-1",
  title: "Seven days in Japan",
  description: "A calm route through Tokyo and Kyoto.",
  destination: "Japan",
  durationDays: 7,
  author: { name: "Traveler" },
  status: "PUBLISHED",
  publishedAt: "2027-03-01T09:30:00.000Z",
  createdAt: "2027-03-01T09:30:00.000Z",
  updatedAt: "2027-03-01T09:30:00.000Z",
  coverKey: null,
  publishedPhotoIds: [],
  groupSize: null,
  showSpend: false,
  spend: null,
  removed: false,
  snapshot: {
    schemaVersion: 1,
    places: [],
    days: Array.from({ length: 7 }, (_, index) => ({
      dayIndex: index + 1,
      notes: null,
      items: [],
    })),
  },
};

const defaultProps = {
  tripId: "trip/one",
  tripName: "Japan Spring 2027",
  destination: "Tokyo, Japan",
  description: "Private trip description",
};

const fetchMock = vi.fn<typeof fetch>();

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function publicationNotFound() {
  return jsonResponse(
    { error: { code: "PUBLICATION_NOT_FOUND", message: "Publication not found." } },
    404,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PublicationManagement", () => {
  it("renders a layout-stable loading state while management data is pending", () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));

    render(<PublicationManagement {...defaultProps} />);

    expect(screen.getByLabelText("Loading sharing information")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading sharing information");
  });

  it("links a published plan to its public page and hides the link once sharing stops", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(publication));
    const { unmount } = render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByRole("link", { name: /View public page/ })).toHaveAttribute(
      "href",
      "/plans/public-plan-1",
    );
    unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse({ ...publication, status: "UNPUBLISHED" }));
    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("Sharing stopped")).toBeVisible();
    expect(screen.queryByRole("link", { name: /View public page/ })).not.toBeInTheDocument();
  });

  it("prefills a never-published form and sends only the frozen request fields", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(publicationNotFound())
      .mockResolvedValueOnce(jsonResponse(publication, 201));

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("Not shared")).toBeVisible();
    expect(screen.getByLabelText("Public plan name")).toHaveValue("Japan Spring 2027");
    expect(screen.getByLabelText("Destination")).toHaveValue("Tokyo, Japan");
    expect(screen.getByLabelText(/Description/)).toHaveValue("Private trip description");

    await user.clear(screen.getByLabelText("Public plan name"));
    await user.type(screen.getByLabelText("Public plan name"), "  Public Japan route  ");
    await user.clear(screen.getByLabelText(/Description/));
    await user.click(screen.getByRole("button", { name: "Share plan" }));

    await waitFor(() => expect(screen.getByText("Shared")).toBeVisible());
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/trips/trip%2Fone/publication",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Public Japan route",
          destination: "Tokyo, Japan",
          description: null,
          showSpend: true,
        }),
      }),
    );
  });

  it("renders published metadata and exposes republish and unpublish controls", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(publication));

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByRole("button", { name: "Update plan template" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Stop sharing" })).toBeEnabled();
    expect(screen.getByText("7 days · Traveler shared")).toBeVisible();
    expect(screen.getByLabelText("Public plan name")).toHaveValue("Seven days in Japan");
  });

  it("counts a one-day shared plan in the singular", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...publication,
        durationDays: 1,
        snapshot: { ...publication.snapshot, days: publication.snapshot.days.slice(0, 1) },
      }),
    );

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("1 day · Traveler shared")).toBeVisible();
  });

  it("renders retained metadata for an unpublished plan without an unpublish action", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...publication, status: "UNPUBLISHED" } satisfies PublicPlanManagementDto),
    );

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("Sharing stopped")).toBeVisible();
    expect(screen.getByText(/Last shared on/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Update plan template" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Stop sharing" })).not.toBeInTheDocument();
  });

  it("explains a plan removed by moderators and offers no way to publish it (L14c)", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...publication,
        status: "UNPUBLISHED",
        removed: true,
      } satisfies PublicPlanManagementDto),
    );

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("Removed by moderators")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(/cannot be shared again/);
    expect(screen.queryByRole("button", { name: "Update plan template" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop sharing" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("disables editable controls while a publish mutation is pending", async () => {
    const user = userEvent.setup();
    let resolvePublish!: (response: Response) => void;
    fetchMock.mockResolvedValueOnce(publicationNotFound()).mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolvePublish = resolve;
        }),
    );

    render(<PublicationManagement {...defaultProps} />);

    await user.click(await screen.findByRole("button", { name: "Share plan" }));

    expect(screen.getByRole("button", { name: "Sharing…" })).toBeDisabled();
    expect(screen.getByLabelText("Public plan name")).toBeDisabled();
    expect(screen.getByLabelText("Destination")).toBeDisabled();
    expect(screen.getByLabelText(/Description/)).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Show cost" })).toBeDisabled();

    resolvePublish(jsonResponse(publication, 201));
    expect(await screen.findByRole("button", { name: "Update plan template" })).toBeEnabled();
  });

  it("shows load errors in an alert and retries the management request", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "INTERNAL_ERROR", message: "Temporarily unavailable." } },
          500,
        ),
      )
      .mockResolvedValueOnce(publicationNotFound());

    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Temporarily unavailable.");
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Not shared")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps a failed republish retry-safe and displays the API error inline", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(publication))
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "INVALID_PUBLICATION_SNAPSHOT", message: "Plan cannot be published." } },
          409,
        ),
      );

    render(<PublicationManagement {...defaultProps} />);

    await user.click(await screen.findByRole("button", { name: "Update plan template" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Plan cannot be published.");
    expect(screen.getByRole("button", { name: "Update plan template" })).toBeEnabled();
    expect(screen.getByLabelText("Public plan name")).toHaveValue("Seven days in Japan");
  });

  it("requires confirmation before unpublishing and updates to the retained state", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(publication))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    render(<PublicationManagement {...defaultProps} />);

    await user.click(await screen.findByRole("button", { name: "Stop sharing" }));
    const dialog = screen.getByRole("dialog", { name: "Stop sharing this plan?" });
    expect(within(dialog).getByRole("button", { name: "Keep sharing" })).toBeEnabled();

    await user.click(within(dialog).getByRole("button", { name: "Confirm stop sharing" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Sharing stopped")).toBeVisible();
    expect(screen.getByRole("button", { name: "Update plan template" })).toBeEnabled();
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/trips/trip%2Fone/publication", {
      method: "DELETE",
    });
  });

  it("asks to republish when the trip cover differs from the public cover", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ...publication, coverKey: "santorini" }))
      .mockResolvedValueOnce(jsonResponse({ ...publication, coverKey: "mountain-temple" }));

    render(<PublicationManagement {...defaultProps} tripCoverKey="mountain-temple" />);

    expect(await screen.findByText("Republish to update the public cover.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Update plan template" }));

    await waitFor(() =>
      expect(screen.queryByText("Republish to update the public cover.")).not.toBeInTheDocument(),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/trips/trip%2Fone/publication",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("asks to republish when the trip cover was removed after sharing", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...publication, coverKey: "mountain-temple" }));

    render(<PublicationManagement {...defaultProps} tripCoverKey={null} />);

    expect(await screen.findByText("Republish to update the public cover.")).toBeVisible();
  });

  it.each([
    { name: "the covers match", tripCoverKey: "mountain-temple" as string | null | undefined },
    { name: "the trip cover is still loading", tripCoverKey: undefined },
  ])("does not show the republish hint when $name", async ({ tripCoverKey }) => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...publication, coverKey: "mountain-temple" }));

    render(<PublicationManagement {...defaultProps} tripCoverKey={tripCoverKey} />);

    expect(await screen.findByRole("button", { name: "Update plan template" })).toBeEnabled();
    expect(screen.queryByText(/Republish to update the public cover/)).not.toBeInTheDocument();
  });

  it("does not show the republish hint before the plan was ever shared", async () => {
    fetchMock.mockResolvedValueOnce(publicationNotFound());

    render(<PublicationManagement {...defaultProps} tripCoverKey="mountain-temple" />);

    expect(await screen.findByRole("button", { name: "Share plan" })).toBeEnabled();
    expect(screen.queryByText(/Republish to update the public cover/)).not.toBeInTheDocument();
  });
});

describe("PublicationManagement photos (Wave D)", () => {
  it("says how many photos will be public, before and after sharing", async () => {
    fetchMock.mockResolvedValueOnce(publicationNotFound());

    render(<PublicationManagement {...defaultProps} tripPhotoIds={["a", "b", "c"]} />);

    expect(await screen.findByText("3 photos will be public on Explore.")).toBeVisible();
    expect(screen.queryByText(/Photos changed since you last shared/)).not.toBeInTheDocument();
  });

  it("uses the singular for one photo and says nothing for none", async () => {
    fetchMock.mockResolvedValueOnce(publicationNotFound());
    const { rerender } = render(<PublicationManagement {...defaultProps} tripPhotoIds={["a"]} />);
    expect(await screen.findByText("1 photo will be public on Explore.")).toBeVisible();

    rerender(<PublicationManagement {...defaultProps} tripPhotoIds={[]} />);
    expect(screen.queryByText(/will be public on Explore/)).not.toBeInTheDocument();
  });

  it.each([
    { name: "a photo was added", now: ["a", "b", "c"], published: ["a", "b"] },
    { name: "a photo was removed", now: ["a"], published: ["a", "b"] },
    { name: "the order changed", now: ["b", "a"], published: ["a", "b"] },
    { name: "photos were added after sharing without any", now: ["a"], published: [] },
  ])("asks to update the plan when $name", async ({ now, published }) => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...publication, publishedPhotoIds: published }));

    render(<PublicationManagement {...defaultProps} tripPhotoIds={now} />);

    expect(
      await screen.findByText("Photos changed since you last shared. Update to show them."),
    ).toBeVisible();
  });

  it.each([
    { name: "the photos are the same", now: ["a", "b"] as string[] | undefined },
    { name: "the photos are still loading", now: undefined },
  ])("shows no photo hint when $name", async ({ now }) => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ...publication, publishedPhotoIds: ["a", "b"] }),
    );

    render(<PublicationManagement {...defaultProps} tripPhotoIds={now} />);

    expect(await screen.findByRole("button", { name: "Update plan template" })).toBeEnabled();
    expect(screen.queryByText(/Photos changed since you last shared/)).not.toBeInTheDocument();
  });

  it("clears the hint once the update publishes the current photos", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ...publication, publishedPhotoIds: ["a"] }))
      .mockResolvedValueOnce(jsonResponse({ ...publication, publishedPhotoIds: ["a", "b"] }));

    render(<PublicationManagement {...defaultProps} tripPhotoIds={["a", "b"]} />);
    expect(await screen.findByText(/Photos changed since you last shared/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Update plan template" }));

    await waitFor(() =>
      expect(screen.queryByText(/Photos changed since you last shared/)).not.toBeInTheDocument(),
    );
  });
});

describe("PublicationManagement Show cost (Wave I)", () => {
  const spend = {
    tier: "MEDIUM" as const,
    currency: "VND",
    total: "18400000",
    perPersonPerDay: "1234567",
  };

  it("checks Show cost on a first publish and explains what it shares", async () => {
    fetchMock.mockResolvedValueOnce(publicationNotFound());
    render(<PublicationManagement {...defaultProps} />);

    const checkbox = await screen.findByRole("checkbox", { name: "Show cost" });
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveAccessibleDescription(
      "Shows the cost per person per day. Individual expenses stay private.",
    );
    expect(screen.queryByText("No expenses recorded yet")).not.toBeInTheDocument();
  });

  it("starts from the stored choice and sends the toggled value", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ ...publication, showSpend: true, spend }))
      .mockResolvedValueOnce(jsonResponse({ ...publication, showSpend: false, spend: null }));

    render(<PublicationManagement {...defaultProps} />);

    const checkbox = await screen.findByRole("checkbox", { name: "Show cost" });
    expect(checkbox).toBeChecked();
    expect(
      screen.getByText("Last shared: Total ₫18.4M · ~₫1.2M per person/day · Mid-range"),
    ).toBeVisible();

    await user.click(checkbox);
    await user.click(screen.getByRole("button", { name: "Update plan template" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as Record<string, unknown>;
    expect(body.showSpend).toBe(false);
    await waitFor(() => expect(screen.queryByText(/^Last shared: Total/)).not.toBeInTheDocument());
    expect(screen.getByRole("checkbox", { name: "Show cost" })).not.toBeChecked();
  });

  it("leaves the box unchecked for a plan stored with the cost hidden", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...publication, showSpend: false }));
    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByRole("checkbox", { name: "Show cost" })).not.toBeChecked();
    expect(screen.queryByText("No expenses recorded yet")).not.toBeInTheDocument();
  });

  it("says there was nothing to share when the trip had no expenses", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ...publication, showSpend: true, spend: null }));
    render(<PublicationManagement {...defaultProps} />);

    expect(await screen.findByText("No expenses recorded yet")).toBeVisible();
  });

  it("shows the amount without a tier for a currency outside the rate table", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...publication,
        showSpend: true,
        spend: { tier: null, currency: "VND", total: "900000", perPersonPerDay: "75000" },
      }),
    );
    render(<PublicationManagement {...defaultProps} />);

    expect(
      await screen.findByText("Last shared: Total ₫900K · ~₫75K per person/day"),
    ).toBeVisible();
  });
});

describe("PublicationManagement in Vietnamese (Wave J)", () => {
  it("translates the published state, Show cost and the stop dialog", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ...publication,
        author: { name: "Lan" },
        showSpend: true,
        spend: { tier: "HIGH", currency: "VND", total: "18400000", perPersonPerDay: "1234567" },
      }),
    );
    const { container } = render(
      <LocaleProvider locale="vi">
        <PublicationManagement {...defaultProps} tripPhotoIds={["a", "b"]} />
      </LocaleProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Công khai lịch trình này" })).toBeVisible();
    expect(screen.getByText("Đã công khai")).toBeVisible();
    expect(screen.getByText("7 ngày · Lan đã công khai")).toBeVisible();
    expect(screen.getByRole("link", { name: /Xem trang công khai/ })).toBeVisible();
    expect(screen.getByText("2 ảnh sẽ được công khai trên Khám phá.")).toBeVisible();
    expect(screen.getByLabelText("Tên lịch trình công khai")).toHaveValue(publication.title);
    expect(screen.getByRole("checkbox", { name: "Hiện chi phí" })).toBeChecked();
    expect(
      screen.getByText(
        /^Lần công khai gần nhất: Tổng 18,4\striệu\s₫ · ~1,2\striệu\s₫\/người\/ngày · Cao cấp$/,
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Cập nhật bản công khai" })).toBeVisible();
    expect(findEnglishLeft(container, [publicationMessages, communityMessages])).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Ẩn khỏi cộng đồng" }));
    const dialog = screen.getByRole("dialog", { name: "Ẩn lịch trình này khỏi cộng đồng?" });
    expect(within(dialog).getByRole("button", { name: "Vẫn công khai" })).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Xác nhận ẩn" })).toBeVisible();
  });

  it("translates the first publish and a known API error code", async () => {
    const user = userEvent.setup();
    fetchMock
      .mockResolvedValueOnce(publicationNotFound())
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: "FORBIDDEN", message: "Only the owner can publish." } }, 403),
      );
    render(
      <LocaleProvider locale="vi">
        <PublicationManagement {...defaultProps} />
      </LocaleProvider>,
    );

    expect(await screen.findByText("Chưa công khai")).toBeVisible();
    expect(screen.getByText("Kiểm tra tên công khai và điểm đến.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Công khai" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bạn không có quyền làm việc này.");
  });
});
