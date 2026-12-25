import type { Locale } from "@/shared/i18n/locales";

// Plan 39 J-D6: Vietnamese text for the API error codes the community screens handle. English
// keeps the server's own message, byte for byte; a code missing here also keeps it.
const VI_API_ERRORS: Readonly<Record<string, string>> = {
  RATE_LIMITED: "Bạn thao tác quá nhanh. Đợi một lát rồi thử lại.",
  AUTH_REQUIRED: "Bạn cần đăng nhập để tiếp tục.",
  ACCOUNT_DISABLED: "Tài khoản này đã bị khóa.",
  FORBIDDEN: "Bạn không có quyền làm việc này.",
  VALIDATION_ERROR: "Thông tin chưa hợp lệ. Kiểm tra lại rồi thử lại.",
  PUBLIC_PLAN_NOT_FOUND: "Lịch trình này không còn được chia sẻ.",
  PUBLICATION_NOT_FOUND: "Lịch trình này chưa được công khai.",
  TRIP_NOT_FOUND: "Không tìm thấy chuyến đi.",
  PHOTO_NOT_FOUND: "Ảnh này không còn công khai nữa.",
  COMMENT_NOT_FOUND: "Bình luận này không còn nữa.",
  CANNOT_REPORT_OWN: "Bạn không thể báo cáo nội dung của chính mình.",
  REPORT_NOT_FOUND: "Báo cáo này đã được xử lý.",
  NOT_FOUND: "Không tìm thấy trang này.",
  PUBLICATION_REMOVED:
    "Lịch trình này đã bị quản trị viên gỡ sau khi xem xét báo cáo nên không thể chia sẻ lại.",
  PLAN_NOT_REMOVED: "Lịch trình này không bị gỡ.",
  INVALID_PUBLICATION_SNAPSHOT: "Không công khai được lịch trình này. Hãy thử lại.",
  AI_UNAVAILABLE: "AI đang bận. Hãy thử lại sau ít phút.",
  AI_DRAFT_FAILED: "AI chưa tạo được lịch trình. Hãy thử lại.",
  GEOCODING_UNAVAILABLE: "Chưa tìm được vị trí các địa điểm. Hãy thử lại sau ít phút.",
  DESTINATION_NOT_FOUND: "Không tìm thấy điểm đến này. Hãy thử một tên khác.",
};

/** The message to show for an API error: the server's in English, the table's in Vietnamese. */
/** Chọn thông báo lỗi API theo ngôn ngữ. */
export function apiErrorMessage(
  locale: Locale,
  code: string | null | undefined,
  serverMessage: string,
): string {
  if (locale !== "vi" || !code) return serverMessage;
  return VI_API_ERRORS[code] ?? serverMessage;
}
