import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LocaleProvider } from "@/shared/i18n/locale-provider";
import { AvatarStack } from "@/shared/ui/avatar";
import { Dialog, DialogContent, DialogTitle } from "@/shared/ui/dialog";
import { PhotoStack } from "@/shared/ui/photo-stack";
import { Sheet, SheetContent, SheetTitle } from "@/shared/ui/sheet";

const photos = [
  { url: "https://photos.test/a.webp", width: 1600, height: 1200, caption: null },
  { url: "https://photos.test/b.webp", width: 1600, height: 1200, caption: null },
];

describe("shared UI default labels in Vietnamese (plan 39 §4.4)", () => {
  it("translates the member stack and the photo stack", () => {
    render(
      <LocaleProvider locale="vi">
        <AvatarStack people={[{ name: "An" }, { name: "Bình" }]} />
        <PhotoStack photos={photos} label="Ảnh Hội An" destination="Hội An" size="compact" />
      </LocaleProvider>,
    );
    expect(screen.getByLabelText("2 thành viên chuyến đi")).toBeInTheDocument();
    const stack = screen.getByRole("button", { name: "Ảnh 1/2. Xem ảnh tiếp theo" });
    expect(stack).toHaveAttribute("aria-roledescription", "chồng ảnh");
    expect(screen.queryByText(/Close|Photo|member/)).toBeNull();
  });

  it("translates the dialog and sheet close buttons", () => {
    const { unmount } = render(
      <LocaleProvider locale="vi">
        <Dialog open>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Hộp thoại</DialogTitle>
          </DialogContent>
        </Dialog>
      </LocaleProvider>,
    );
    expect(screen.getByRole("button", { name: "Đóng hộp thoại" })).toBeInTheDocument();
    unmount();
    render(
      <LocaleProvider locale="vi">
        <Sheet open>
          <SheetContent aria-describedby={undefined}>
            <SheetTitle>Bảng</SheetTitle>
          </SheetContent>
        </Sheet>
      </LocaleProvider>,
    );
    expect(screen.getByRole("button", { name: "Đóng bảng" })).toBeInTheDocument();
  });

  it("keeps English without a provider", () => {
    render(<AvatarStack people={[{ name: "An" }]} />);
    expect(screen.getByLabelText("1 trip member")).toBeInTheDocument();
  });
});
