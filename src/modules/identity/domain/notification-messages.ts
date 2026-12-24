import { defineMessages } from "@/shared/i18n/messages";

// Plan 40 K3: the bell in the navbar and the sentence of each notification type. Names and amounts
// arrive already formatted; a missing actor is a deleted account, a missing trip a trip-less event.

export const notificationMessages = defineMessages(
  {
    bell: (unread: number) =>
      unread === 0
        ? "Notifications"
        : `Notifications, ${unread > 99 ? "more than 99" : unread} unread`,
    title: "Notifications",
    description: "Updates about your trips and plans.",
    loading: "Loading notifications…",
    empty: "No notifications yet.",
    error: "Notifications could not be loaded.",
    retry: "Try again",
    markAllRead: "Mark all as read",
    loadMore: "Show more",
    unread: "Unread",
    someone: "A former member",
    aTrip: "a trip",
    text: {
      MEMBER_JOINED: (actor: string, trip: string) => `${actor} joined ${trip}.`,
      EXPENSE_SPLIT_ADDED: (actor: string, trip: string, description: string, share: string) =>
        `${actor} added “${description}” in ${trip}. Your share: ${share}.`,
      SETTLEMENT_PAID_BY_PAYER: (actor: string, trip: string, amount: string) =>
        `${actor} marked ${amount} as paid to you in ${trip}.`,
      SETTLEMENT_PAID_BY_RECEIVER: (actor: string, trip: string, amount: string) =>
        `${actor} confirmed getting your ${amount} in ${trip}.`,
      CHECKLIST_ASSIGNED: (actor: string, trip: string, item: string) =>
        `${actor} asked you to take care of “${item}” in ${trip}.`,
      OWNERSHIP_TRANSFERRED: (trip: string) =>
        `You are now the owner of ${trip}: the previous owner deleted their account.`,
      PUBLIC_PLAN_COMMENTED: (actor: string, title: string) =>
        `${actor} commented on your plan “${title}”.`,
      POLL_CREATED: (actor: string, trip: string, question: string) =>
        `${actor} started a poll in ${trip}: “${question}”.`,
      PAYMENT_REMINDER: (actor: string, trip: string, amount: string) =>
        `${actor} reminds you to pay them ${amount} in ${trip}.`,
      PUBLIC_PLAN_REMOVED: (title: string) =>
        `Your plan “${title}” was removed from Explore after a review of reports. It cannot be shared again.`,
    },
  },
  {
    bell: (unread) =>
      unread === 0 ? "Thông báo" : `Thông báo, ${unread > 99 ? "hơn 99" : unread} chưa đọc`,
    title: "Thông báo",
    description: "Tin mới về chuyến đi và lịch trình của bạn.",
    loading: "Đang tải thông báo…",
    empty: "Chưa có thông báo nào.",
    error: "Không tải được thông báo.",
    retry: "Thử lại",
    markAllRead: "Đánh dấu tất cả đã đọc",
    loadMore: "Xem thêm",
    unread: "Chưa đọc",
    someone: "Một thành viên cũ",
    aTrip: "một chuyến đi",
    text: {
      MEMBER_JOINED: (actor, trip) => `${actor} đã tham gia ${trip}.`,
      EXPENSE_SPLIT_ADDED: (actor, trip, description, share) =>
        `${actor} đã thêm khoản chi “${description}” trong ${trip}. Phần của bạn: ${share}.`,
      SETTLEMENT_PAID_BY_PAYER: (actor, trip, amount) =>
        `${actor} đã đánh dấu đã trả bạn ${amount} trong ${trip}.`,
      SETTLEMENT_PAID_BY_RECEIVER: (actor, trip, amount) =>
        `${actor} đã xác nhận nhận được ${amount} của bạn trong ${trip}.`,
      CHECKLIST_ASSIGNED: (actor, trip, item) =>
        `${actor} đã giao cho bạn việc “${item}” trong ${trip}.`,
      OWNERSHIP_TRANSFERRED: (trip) => `Bạn giờ là chủ chuyến đi ${trip}: chủ cũ đã xóa tài khoản.`,
      PUBLIC_PLAN_COMMENTED: (actor, title) =>
        `${actor} đã bình luận về lịch trình “${title}” của bạn.`,
      POLL_CREATED: (actor, trip, question) =>
        `${actor} đã tạo bình chọn trong ${trip}: “${question}”.`,
      PAYMENT_REMINDER: (actor, trip, amount) => `${actor} nhắc bạn trả ${amount} trong ${trip}.`,
      PUBLIC_PLAN_REMOVED: (title) =>
        `Lịch trình “${title}” của bạn đã bị gỡ khỏi Khám phá sau khi xem xét báo cáo. Bạn không thể chia sẻ lại lịch trình này.`,
    },
  },
);
