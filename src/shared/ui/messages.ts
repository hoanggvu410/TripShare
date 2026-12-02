import { defineMessages } from "@/shared/i18n/messages";

// Plan 39 §4.4: default labels of the shared UI primitives.
export const uiMessages = defineMessages(
  {
    closeDialog: "Close dialog",
    closePanel: "Close panel",
    closeToast: "Close toast",
    notifications: "Notifications",
    tripMembers: (count: number) => `${count} trip ${count === 1 ? "member" : "members"}`,
    photoStack: "photo stack",
    nextPhoto: ({ current, total }: { current: number; total: number }) =>
      `Photo ${current} of ${total}. Show next photo`,
  },
  {
    closeDialog: "Đóng hộp thoại",
    closePanel: "Đóng bảng",
    closeToast: "Đóng thông báo",
    notifications: "Thông báo",
    tripMembers: (count) => `${count} thành viên chuyến đi`,
    photoStack: "chồng ảnh",
    nextPhoto: ({ current, total }) => `Ảnh ${current}/${total}. Xem ảnh tiếp theo`,
  },
);
