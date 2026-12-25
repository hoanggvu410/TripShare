import * as React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  usePathname: () => "/trips/trip-1",
}));

import type { TripPhotoDto } from "@/modules/trips/domain/photos";
import {
  EmptyTrips,
  HappeningNowCard,
  TripRow,
  TripsPlanWithAiLink,
  type TripListItem,
} from "@/modules/trips/ui/directory/trip-directory";
import { DeleteTripSection, PlanModeSettings } from "@/modules/trips/ui/management/trip-actions";
import { CreateTripForm } from "@/modules/trips/ui/management/trip-form";
import { InviteAccept } from "@/modules/trips/ui/members/invite-accept";
import {
  InviteLinkButton,
  LeaveTripButton,
  RemoveMemberButton,
} from "@/modules/trips/ui/members/member-actions";
import { tripApiErrorText } from "@/modules/trips/ui/messages";
import { describePhotoError, PhotosApiError } from "@/modules/trips/ui/photos/photos-api";
import { TripPhotosDialog } from "@/modules/trips/ui/photos/trip-photos-dialog";
import { TripAttribution } from "@/modules/trips/ui/trip-attribution";
import { TripHeader } from "@/modules/trips/ui/trip-header";
import { createCoreTripNavigation } from "@/modules/trips/ui/trip-navigation";
import { TripTabs } from "@/modules/trips/ui/trip-tabs";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

// Plan 39 (WJ-J3): every trips module component in Vietnamese, with no English UI words left.
// Fixtures use Vietnamese names so user content cannot trip the scan. "Link" is not scanned: the
// glossary keeps it in Vietnamese ("Link mời").

const ENGLISH =
  /\b(the|and|of|with|could|again|trips?|members?|owner|add|delete|remove|cancel|save|loading|photos?|plan|expenses?|days?|back|share|join|joining|leave|create|copy|copied|cover|you|your|open|view|start|more|edit|only|everyone|invite|settle|overview|caption|first|uploads?|owes|owed|people|person|completed|today|destination|currency|name|ticket|admit|browse)\b/i;

/** Visible text plus the accessible names and hints a screen reader or placeholder shows. */
function shownText(root: HTMLElement = document.body): string {
  const attributes = Array.from(
    root.querySelectorAll("[aria-label],[placeholder],[title],[alt]"),
  ).flatMap((element) =>
    ["aria-label", "placeholder", "title", "alt"].map((name) => element.getAttribute(name) ?? ""),
  );
  return [root.textContent ?? "", ...attributes].join(" \n ");
}

function expectNoEnglish(root?: HTMLElement) {
  const text = shownText(root);
  expect(text.match(ENGLISH)?.[0], text).toBeUndefined();
}

function renderVi(ui: React.ReactElement) {
  return render(<LocaleProvider locale="vi">{ui}</LocaleProvider>);
}

const trip: TripListItem = {
  id: "trip-1",
  name: "Đà Lạt mộng mơ",
  description: null,
  destination: "Đà Lạt",
  startDate: "2027-03-24",
  endDate: "2027-03-27",
  currency: "VND",
  planMode: "EDIT",
  role: "OWNER",
  coverKey: null,
};

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("trips module UI in Vietnamese", () => {
  it("TripHeader, TripTabs and TripAttribution", () => {
    renderVi(
      <>
        <TripHeader
          title="Đà Lạt mộng mơ"
          destination="Đà Lạt"
          dateRange="24–27 thg 3, 2027"
          canShare
          showMore
        />
        <TripTabs
          items={createCoreTripNavigation({
            routeBase: "/trips/trip-1",
            planCount: 2,
            memberCount: 3,
            locale: "vi",
          })}
          activeValue="plan"
        />
        <TripAttribution
          locale="vi"
          attribution={{ publicPlanId: "p1", authorName: "Lan", publicLinkAvailable: true }}
        />
      </>,
    );
    expect(screen.getByRole("link", { name: "Quay lại" })).toHaveAttribute("href", "/trips");
    expect(screen.getByText("Đến")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chia sẻ" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Các mục của chuyến đi" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Lịch trình\s*2/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Thành viên\s*3/ })).toBeInTheDocument();
    expect(screen.getByText("Tác giả gốc: Lan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Xem lịch trình gốc" })).toBeInTheDocument();
    expectNoEnglish();
  });

  it("the My Trips directory: rows, the happening-now board and the empty state", () => {
    render(
      <>
        <ul>
          <TripRow trip={trip} referenceDate="2027-03-01" locale="vi" />
          <TripRow trip={trip} referenceDate="2027-04-01" locale="vi" />
        </ul>
        <HappeningNowCard trip={trip} referenceDate="2027-03-25" locale="vi" />
        <EmptyTrips createHref="/trips/new" planDraftEnabled locale="vi" />
        <TripsPlanWithAiLink planDraftEnabled locale="vi" />
      </>,
    );
    expect(screen.getAllByRole("link", { name: "Mở chuyến đi Đà Lạt mộng mơ" })).toHaveLength(3);
    expect(screen.getByText("ngày nữa")).toBeInTheDocument();
    expect(screen.getByText("Đã xong")).toBeInTheDocument();
    expect(screen.getByText(/Ngày 2 \/ 4 · Thứ Năm/)).toBeInTheDocument();
    expect(screen.getByText("Lịch trình hôm nay")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Chưa có chuyến đi nào." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tạo chuyến đi" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Lên lịch trình với AI" })).toHaveLength(2);
    expect(screen.getAllByText(/24–27 thg 3, 2027/).length).toBeGreaterThan(0);
    expectNoEnglish();
  });

  it("CreateTripForm with its preview, date error and a translated API error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: { code: "VALIDATION_ERROR", message: "Request validation failed." } },
          { status: 400 },
        ),
      ),
    );
    const user = userEvent.setup();
    const { container } = renderVi(<CreateTripForm planDraftEnabled />);
    expect(screen.getByRole("heading", { name: "Tạo chuyến đi" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Ví dụ: Cuối tuần ở Đà Lạt")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "VND · Đồng Việt Nam" })).toBeInTheDocument();
    expect(screen.getByText("Chọn ngày đi")).toBeInTheDocument();
    expectNoEnglish();

    await user.type(screen.getByLabelText("Tên chuyến đi"), "Hè");
    await user.type(screen.getByLabelText("Điểm đến"), "Huế");
    const start = container.querySelector<HTMLInputElement>("input[name=startDate]")!;
    const end = container.querySelector<HTMLInputElement>("input[name=endDate]")!;
    await user.type(start, "2027-03-24");
    await user.type(end, "2027-03-20");
    expect(screen.getByText("Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.")).toBeInTheDocument();
    await user.clear(end);
    await user.type(end, "2027-03-26");
    expect(screen.getByText("3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tạo chuyến đi" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.",
    );
    expectNoEnglish();
  });

  it("plan mode and delete trip, including the confirmation dialog", async () => {
    const user = userEvent.setup();
    renderVi(
      <>
        <PlanModeSettings tripId="trip-1" planMode="EDIT" />
        <DeleteTripSection tripId="trip-1" />
      </>,
    );
    expect(screen.getByRole("group", { name: "Quyền sửa lịch trình" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mọi người đều sửa được" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Chỉ xem" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Xóa chuyến đi" }));
    const dialog = screen.getByRole("dialog", { name: "Xóa chuyến đi này?" });
    expect(within(dialog).getByRole("button", { name: "Hủy" })).toBeInTheDocument();
    expectNoEnglish();
  });

  it("the invite link button, with a copied link", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ inviteUrl: "https://x.test/i/abc" })),
    );
    const user = userEvent.setup();
    renderVi(<InviteLinkButton tripId="trip-1" />);
    await user.click(screen.getByRole("button", { name: "Tạo link mời" }));
    expect(await screen.findByRole("textbox", { name: "Link mời vào chuyến đi" })).toHaveValue(
      "https://x.test/i/abc",
    );
    expect(screen.getByRole("button", { name: "Sao chép" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Mã QR của link mời" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tải mã QR" })).toBeInTheDocument();
    expectNoEnglish();
  });

  it("remove and leave dialogs with balances, money in vi format and OUTSTANDING_BALANCE", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: "OUTSTANDING_BALANCE",
              message: "You still owe 120000 VND in this trip.",
            },
          },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderVi(
      <>
        <RemoveMemberButton
          tripId="trip-1"
          userId="u2"
          name="Mai"
          balance={{ amount: "300000", currency: "VND", direction: "owes" }}
        />
        <LeaveTripButton tripId="trip-1" />
      </>,
    );
    await user.click(screen.getByRole("button", { name: "Xóa Mai khỏi chuyến đi" }));
    const remove = screen.getByRole("dialog", { name: "Xóa Mai khỏi chuyến đi?" });
    expect(remove).toHaveAccessibleDescription(
      /Họ không thể tham gia lại bằng link mời cũ\.\s*Mai vẫn còn nợ 300\.000\s₫\./,
    );
    expect(within(remove).getByRole("button", { name: "Vẫn xóa" })).toBeInTheDocument();
    expectNoEnglish();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Rời chuyến đi" }));
    const leave = screen.getByRole("dialog", { name: "Rời chuyến đi này?" });
    await user.click(within(leave).getByRole("button", { name: "Rời chuyến đi" }));
    expect(await within(leave).findByRole("alert")).toHaveTextContent(
      "Bạn vẫn còn khoản chưa thanh toán trong chuyến đi.",
    );
    expect(within(leave).getByRole("button", { name: "Vẫn rời" })).toBeInTheDocument();
    expectNoEnglish();
  });

  it("InviteAccept, with MEMBER_REMOVED translated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: { code: "MEMBER_REMOVED", message: "You were removed from this trip." } },
          { status: 403 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderVi(<InviteAccept token="t" email="lan@vidu.vn" />);
    expect(screen.getByRole("heading", { name: "Đã có chỗ cho bạn." })).toBeInTheDocument();
    expect(screen.getByText(/Tham gia bằng/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tham gia chuyến đi" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Bạn đã bị xóa khỏi chuyến đi này. Hãy xin chủ chuyến đi một link mời mới.",
    );
    expectNoEnglish();
  });

  it("TripPhotosDialog with photos, a caption editor and a delete confirmation", async () => {
    const photo = (index: number): TripPhotoDto => ({
      id: `p${index}`,
      url: `https://photos.test/${index}.webp`,
      width: 1600,
      height: 1200,
      caption: index === 0 ? "Hồ Xuân Hương" : null,
      position: index,
      createdAt: "2026-11-05T00:00:00.000Z",
      mine: index === 0,
      addedBy: "Lan",
      shareable: index === 0,
      blocked: false,
    });
    const user = userEvent.setup();
    renderVi(
      <TripPhotosDialog
        isOwner
        tripId="trip-1"
        open
        onOpenChange={() => undefined}
        photos={[photo(0), photo(1)]}
        setPhotos={() => undefined}
        uploadsEnabled
      />,
    );
    const dialog = screen.getByRole("dialog", { name: "Ảnh chuyến đi" });
    expect(dialog).toHaveAccessibleDescription(
      "Tối đa 10 ảnh. Ảnh đầu tiên là ảnh bìa của chuyến đi.",
    );
    expect(within(dialog).getByRole("button", { name: "Thêm ảnh" })).toBeInTheDocument();
    expect(within(dialog).getByText("Bìa")).toBeInTheDocument();
    expect(within(dialog).getByText("Chưa có chú thích")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Đưa ảnh 2 lên đầu" })).toBeInTheDocument();
    expectNoEnglish();

    await user.click(within(dialog).getByRole("button", { name: "Xóa ảnh 2" }));
    expect(within(dialog).getByRole("group", { name: "Xóa ảnh 2?" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Sửa chú thích của ảnh 1" }));
    expect(
      within(dialog).getByRole("textbox", { name: "Chú thích của ảnh 1" }),
    ).toBeInTheDocument();
    expectNoEnglish();
  });

  it("describes photo and API errors in Vietnamese and keeps unknown server text", () => {
    expect(
      describePhotoError(new PhotosApiError("x", 429, "RATE_LIMITED", 90), undefined, "vi"),
    ).toBe("Bạn đã thêm khá nhiều ảnh. Hãy thử lại sau 2 phút.");
    expect(
      describePhotoError(new PhotosApiError("x", 409, "PHOTO_LIMIT_REACHED"), undefined, "vi"),
    ).toBe("Chuyến đi này đã có 10 ảnh.");
    expect(describePhotoError(new Error("x"), undefined, "vi")).toBe(
      "Không thêm được ảnh này. Hãy thử lại.",
    );
    expect(tripApiErrorText("vi", { code: "SOMETHING_NEW", message: "Server text." }, "x")).toBe(
      "Server text.",
    );
    expect(
      tripApiErrorText("en", { code: "TRIP_NOT_FOUND", message: "Trip was not found." }, "x"),
    ).toBe("Trip was not found.");
  });
});
