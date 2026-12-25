import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/planning/ui/place-map-loader", () => ({
  PlaceMapLoader: () => <div data-testid="place-map" />,
}));
vi.mock("@/modules/planning/ui/realtime-plan-boundary", () => ({
  RealtimePlanBoundary: () => <div data-testid="realtime-plan" />,
}));
const environment = vi.hoisted(() => ({ cartoBasemapsKey: "" }));
vi.mock("@/shared/env/public", () => ({ publicEnvironment: environment }));

import {
  decodePlanDocument,
  encodePlanDocument,
  type PlanDocumentSnapshot,
} from "@/modules/collaboration/domain/yjs-document";
import type { DestinationSuggestionDto, PlaceDto } from "@/modules/planning/domain/dto";
import { CollaborativePlanWorkspace } from "@/modules/planning/ui/collaborative-plan-workspace";
import { DestinationCombobox } from "@/modules/planning/ui/destination-combobox";
import { ItineraryItem } from "@/modules/planning/ui/itinerary-item";
import { planApiErrorText } from "@/modules/planning/ui/messages";
import PlaceMap from "@/modules/planning/ui/place-map";
import { PlanPlaceWorkspace } from "@/modules/planning/ui/plan-place-workspace";
import { LocaleProvider } from "@/shared/i18n/locale-provider";

// Plan 39 §4.4: every planning component in Vietnamese, with no English left in its text or in
// the attributes a screen reader or a sighted reader meets.
const ENGLISH =
  /\b(Add|Edit|Save|Saving|Cancel|Day|Place|places?|Time|Note|Position|Saved|saved|Trip|trip|Remove|Delete|Search|search|Comments?|Group|plan|Plan|Where|View|Collaborative|Choose|Show|Loading|Tips|hour|Lines|Map|map|Suggestions?|Pick|Drag|Address|Latitude|Longitude|Coordinates|Rating|Post|Write|Collapse|Open|of)\b/;

function englishIn(element: HTMLElement) {
  const attributes = [...element.querySelectorAll("[aria-label],[placeholder],[title]")].flatMap(
    (node) =>
      ["aria-label", "placeholder", "title"]
        .map((name) => node.getAttribute(name))
        .filter((value): value is string => Boolean(value)),
  );
  const text = [element.textContent ?? "", ...attributes].join("\n");
  return text.match(ENGLISH)?.[0] ?? null;
}

const inVietnamese = (children: ReactNode) =>
  render(<LocaleProvider locale="vi">{children}</LocaleProvider>);

function place(id: string, name: string, latitude = 21, longitude = 105): PlaceDto {
  return {
    id,
    tripId: "trip-1",
    name,
    address: null,
    category: null,
    latitude,
    longitude,
    addedBy: "user-1",
    createdAt: "2026-12-01T00:00:00.000Z",
  };
}

const lake = place("p1", "Hồ Hoàn Kiếm");
const temple = place("p2", "Đền Ngọc Sơn");
const places = [lake, temple];

const snapshot: PlanDocumentSnapshot = {
  schemaVersion: 1,
  days: [
    {
      id: "day-1",
      dayIndex: 1,
      date: "2026-12-08",
      items: [
        { id: "a", placeId: "p1", order: 0, startTime: "07:00", notes: "Đi bộ buổi sáng" },
        { id: "b", placeId: "p2", order: 1 },
      ],
    },
    { id: "day-2", dayIndex: 2, date: "2026-12-09", items: [] },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("planning UI in Vietnamese (plan 39 §4.4)", () => {
  it("translates the day tabs, the stop rows and the add-place picker", async () => {
    const user = userEvent.setup();
    const { container } = inVietnamese(
      <CollaborativePlanWorkspace
        document={decodePlanDocument(encodePlanDocument(snapshot))}
        snapshot={snapshot}
        places={places}
        canWrite
        onPlaceSelect={vi.fn()}
        onRouteChange={vi.fn()}
        onRequestNewPlace={vi.fn()}
      />,
    );
    expect(screen.getByRole("region", { name: "Lịch trình cùng chỉnh sửa" })).toBeVisible();
    expect(screen.getByText("Cùng chỉnh sửa")).toBeVisible();
    const tabs = within(screen.getByRole("group", { name: "Chọn ngày" })).getAllByRole("button");
    expect(tabs[0]).toHaveTextContent("Ngày 1");
    expect(tabs[0]).toHaveTextContent(/thg 12 · 2 địa điểm/);
    expect(tabs[1]).toHaveTextContent("Ngày 2");
    expect(screen.getByRole("heading", { name: "Ngày 1" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Ghi chú chuyến đi" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Ghi chú cho ngày này" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sửa Hồ Hoàn Kiếm" })).toHaveTextContent("Sửa");
    expect(screen.getByRole("button", { name: "07:00, đổi giờ cho Hồ Hoàn Kiếm" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Thêm giờ cho Đền Ngọc Sơn" })).toHaveTextContent(
      "Thêm giờ",
    );
    expect(screen.getByRole("button", { name: "Xóa Hồ Hoàn Kiếm khỏi Ngày 1" })).toBeVisible();
    expect(screen.getAllByText("Địa điểm đã lưu").length).toBe(2);
    expect(englishIn(container)).toBeNull();

    const picker = screen.getByRole("combobox", { name: "Thêm địa điểm vào Ngày 1" });
    expect(picker).toHaveAttribute("placeholder", "Tìm địa điểm đã lưu");
    await user.click(picker);
    const list = screen.getByRole("listbox", { name: "Địa điểm đã lưu" });
    expect(within(list).getByRole("option", { name: "Thêm địa điểm mới…" })).toBeVisible();
    expect(
      screen.getByText("2 địa điểm. Dùng phím mũi tên lên và xuống để chọn."),
    ).toBeInTheDocument();
    await user.type(picker, "xyz");
    expect(screen.getAllByText("Không có địa điểm đã lưu nào khớp với “xyz”.").length).toBe(2);
    await user.clear(picker);
    await user.type(picker, "ngoc");
    await user.keyboard("{Enter}");
    expect(screen.getByText("Đã thêm Đền Ngọc Sơn vào Ngày 1.")).toBeInTheDocument();
  });

  it("translates a stop's Edit form, its time hint and error", async () => {
    const user = userEvent.setup();
    inVietnamese(
      <CollaborativePlanWorkspace
        document={decodePlanDocument(encodePlanDocument(snapshot))}
        snapshot={snapshot}
        places={places}
        canWrite
        onPlaceSelect={vi.fn()}
        onRouteChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Sửa Hồ Hoàn Kiếm" }));
    const form = screen.getByRole("form", { name: "Sửa Hồ Hoàn Kiếm" });
    expect(within(form).getByRole("combobox", { name: "Địa điểm" })).toHaveValue("Hồ Hoàn Kiếm");
    const time = within(form).getByRole("textbox", { name: "Giờ" });
    expect(time).toHaveAccessibleDescription("Dạng 24 giờ. Để trống nếu không có giờ.");
    expect(within(form).getByRole("textbox", { name: "Ghi chú" })).toHaveAttribute(
      "placeholder",
      "Mẹo, vé, đồ cần mang",
    );
    const day = within(form).getByRole("combobox", { name: "Ngày" });
    expect(within(day).getAllByRole("option")[0]).toHaveTextContent(/^Ngày 1 · 8 thg 12$/);
    const position = within(form).getByRole("combobox", { name: "Vị trí" });
    expect(
      within(position)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["1 trên 2", "2 trên 2"]);
    expect(within(form).getByRole("button", { name: "Lưu" })).toBeEnabled();
    expect(within(form).getByRole("button", { name: "Hủy" })).toBeVisible();
    expect(englishIn(form)).toBeNull();

    await user.clear(time);
    await user.type(time, "2599");
    expect(time).toHaveAccessibleDescription("Nhập giờ dạng 24 giờ, ví dụ 07:30 hoặc 19:00.");
    expect(within(form).getByRole("button", { name: "Lưu" })).toBeDisabled();
  });

  it("translates the read-only plan badge", () => {
    inVietnamese(
      <CollaborativePlanWorkspace
        document={decodePlanDocument(encodePlanDocument(snapshot))}
        snapshot={snapshot}
        places={places}
        canWrite={false}
        onPlaceSelect={vi.fn()}
        onRouteChange={vi.fn()}
      />,
    );
    expect(screen.getByText("Chỉ xem")).toBeVisible();
  });

  it("translates the Plan page workspace, the Add place sheet and place search", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ error: { code: "GEOCODING_UNAVAILABLE" } }, 503)),
    );
    const { container } = inVietnamese(
      <PlanPlaceWorkspace
        tripId="trip-1"
        currentUserId="user-1"
        initialAccess={{ currentUserRole: "OWNER", planMode: "EDIT" }}
        initialPlaces={[lake]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Đi đâu, và khi nào?" })).toBeVisible();
    expect(screen.getByText("Lịch trình của nhóm")).toBeVisible();
    expect(screen.getByText("1 địa điểm đã lưu")).toBeVisible();
    expect(
      within(screen.getByRole("region", { name: "Địa điểm đã lưu" })).getByText("1 địa điểm"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Mở danh sách lịch trình" })).toBeInTheDocument();
    expect(screen.getByText("Bản đồ chuyến đi")).toBeInTheDocument();
    expect(englishIn(container)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Thêm địa điểm" }));
    const sheet = screen.getByRole("dialog", { name: "Thêm địa điểm" });
    expect(within(sheet).getByText("Tìm kiếm hoặc chọn một điểm trên bản đồ.")).toBeVisible();
    const search = within(sheet).getByRole("combobox", { name: "Tìm địa điểm" });
    expect(search).toHaveAttribute("placeholder", "Ví dụ: Cầu Rồng, Đà Nẵng…");
    for (const label of ["Tên địa điểm", "Địa chỉ", "Loại địa điểm"]) {
      expect(within(sheet).getByRole("textbox", { name: label })).toBeVisible();
    }
    expect(within(sheet).getByRole("spinbutton", { name: "Vĩ độ" })).toBeVisible();
    expect(within(sheet).getByRole("spinbutton", { name: "Kinh độ" })).toBeVisible();
    expect(within(sheet).getByRole("button", { name: "Lưu địa điểm" })).toBeVisible();
    expect(within(sheet).getByRole("button", { name: "Hủy" })).toBeVisible();
    expect(englishIn(sheet)).toBeNull();

    await user.type(search, "Cầu Rồng");
    expect(
      await within(sheet).findByText(
        "Tìm kiếm đang tạm ngừng. Hãy bấm vào bản đồ hoặc nhập tọa độ.",
      ),
    ).toBeVisible();
  });

  it("translates place details, comments and a PLACE_IN_USE error", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "DELETE"
          ? jsonResponse(
              {
                error: {
                  code: "PLACE_IN_USE",
                  message: "Remove this place from the itinerary before deleting it.",
                },
              },
              409,
            )
          : jsonResponse([]),
      ),
    );
    inVietnamese(
      <PlanPlaceWorkspace
        tripId="trip-1"
        currentUserId="user-1"
        initialAccess={{ currentUserRole: "OWNER", planMode: "EDIT" }}
        initialPlaces={[lake]}
      />,
    );
    await user.click(
      within(screen.getByRole("region", { name: "Địa điểm đã lưu" })).getByRole("button", {
        name: /^1\s*Hồ Hoàn Kiếm/,
      }),
    );
    const sheet = screen.getByRole("dialog", { name: "Hồ Hoàn Kiếm" });
    expect(await within(sheet).findByText("Chưa có bình luận nào.")).toBeVisible();
    expect(within(sheet).getByText("Loại địa điểm")).toBeVisible();
    expect(within(sheet).getByText("Tọa độ")).toBeVisible();
    expect(within(sheet).getByRole("heading", { name: "Bình luận" })).toBeVisible();
    expect(within(sheet).getByRole("textbox", { name: "Viết bình luận" })).toBeVisible();
    const rating = within(sheet).getByRole("combobox", { name: "Đánh giá (không bắt buộc)" });
    expect(within(rating).getByRole("option", { name: "Không đánh giá" })).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Đăng bình luận" })).toBeDisabled();
    expect(within(sheet).getByRole("button", { name: "Sửa" })).toBeVisible();
    expect(englishIn(sheet)).toBeNull();

    await user.click(within(sheet).getByRole("button", { name: "Xóa" }));
    expect(confirm).toHaveBeenCalledWith("Xóa Hồ Hoàn Kiếm khỏi chuyến đi?");
    await waitFor(() =>
      expect(within(sheet).getByRole("alert")).toHaveTextContent(
        "Hãy bỏ địa điểm này khỏi lịch trình trước khi xóa.",
      ),
    );
  });

  it("translates destination suggestions and their status", async () => {
    const user = userEvent.setup();
    const suggestion: DestinationSuggestionDto = {
      name: "Hà Giang",
      label: "Hà Giang · Tuyên Quang, Việt Nam",
      countryCode: "VN",
      latitude: 22.8,
      longitude: 104.98,
      extent: null,
      kind: "city",
    } as DestinationSuggestionDto;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ results: [suggestion] })),
    );
    const { container } = inVietnamese(<DestinationCombobox id="destination" />);
    const input = screen.getByRole("combobox");
    await user.type(input, "Hà G");
    const list = await screen.findByRole("listbox", { name: "Gợi ý" });
    expect(within(list).getAllByRole("option")).toHaveLength(1);
    expect(
      screen.getByText("1 gợi ý. Dùng phím mũi tên lên và xuống để chọn."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "LocationIQ.com" }).parentElement).toHaveTextContent(
      "Tìm kiếm bởi Photon và LocationIQ.com · © Những người đóng góp OpenStreetMap",
    );
    expect(englishIn(container)).toBeNull();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(screen.getByText("Đã chọn Hà Giang · Tuyên Quang, Việt Nam.")).toBeInTheDocument();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({}, 503)),
    );
    await user.clear(input);
    await user.type(input, "Sa Pa");
    expect(
      await screen.findByText("Chưa có gợi ý lúc này. Bạn cứ tiếp tục nhập điểm đến."),
    ).toBeVisible();
  });

  it("names the map region and translates its route note", () => {
    const { container } = inVietnamese(
      <PlaceMap
        places={[place("p1", "Chùa Cầu", 15.8771, 108.3261), place("p2", "Hội An", 15.88, 108.33)]}
        routePlaceIds={["p1", "p2"]}
        onSelect={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Đường nối cho biết thứ tự điểm dừng, không phải lộ trình."),
    ).toBeVisible();
    expect(container.textContent).not.toMatch(/Lines show|Map tiles/);
    expect(screen.getByRole("region", { name: "Bản đồ địa điểm của chuyến đi" })).toBeVisible();
  });

  it("translates ItineraryItem through its locale prop", () => {
    const { container } = render(
      <ItineraryItem locale="vi" time="07:00" title="Hồ Hoàn Kiếm" canDrag onMenu={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Sắp xếp lại Hồ Hoàn Kiếm" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Thao tác khác cho Hồ Hoàn Kiếm" })).toBeVisible();
    expect(englishIn(container)).toBeNull();
  });
});

describe("planApiErrorText", () => {
  it("keeps English status text and refines known codes in Vietnamese", () => {
    expect(planApiErrorText("en", 409, "PLACE_IN_USE")).toBe(
      "Could not complete the action. Please try again.",
    );
    expect(planApiErrorText("vi", 403, undefined)).toBe(
      "Bạn không có quyền làm việc này. Lịch trình có thể đã chuyển sang chỉ xem.",
    );
    expect(planApiErrorText("vi", 500, "SOMETHING_NEW")).toBe(
      "Không thực hiện được thao tác. Vui lòng thử lại.",
    );
  });
});
