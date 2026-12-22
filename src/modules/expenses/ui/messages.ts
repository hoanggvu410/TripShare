import { EXPENSE_CATEGORY_PRESETS } from "@/modules/expenses/domain/receipt-scan";
import { plural } from "@/shared/format/plural";
import type { Locale } from "@/shared/i18n/locales";
import { defineMessages, type Shape } from "@/shared/i18n/messages";

// Plan 39 §4.4–4.5: text owned by the expenses module UI and the trip Expenses page.
// Vietnamese: sentence case, "bạn", verbs on buttons; glossary terms only.

export const expenseMessages = defineMessages(
  {
    page: {
      metaTitle: "Expenses · TripShare",
      loading: "Loading expenses…",
      traveler: "Traveler",
      member: "Member",
      unsupportedTitle: (currency: string) => `Expenses in ${currency} are not supported yet`,
      unsupportedBody: "The owner can change the trip currency.",
    },
    names: {
      formerMember: "Former member",
      left: (name: string) => `${name} (left)`,
    },
    dashboard: {
      heading: "Shared expenses",
      groupTotal: "Group total",
      recorded: (count: number) => `${plural(count, "expense")} recorded`,
      addExpense: "Add expense",
      yourShare: "Your share",
      youOwe: "You owe",
      youAreOwed: "You are owed",
      everythingSettled: "Everything is settled",
      retry: "Try again",
      updating: "Updating expenses…",
      balancesAside: "Balances and suggested transfers",
      groupBalances: "Group balances",
      people: (count: number) => plural(count, "person", "people"),
      you: "You",
      owes: "Owes",
      settled: "Settled",
      isOwed: "Is owed",
      spendingByCategory: "Spending by category",
      noCategories: "No categories yet",
      expensesHeading: "Expenses",
      exportCsv: "Export CSV",
      exportCsvHint: "Download every expense as a spreadsheet file (Excel, Google Sheets).",
      filterByCategory: "Filter by category",
      all: (count: number) => `All (${count})`,
      emptyInCategory: "No expenses in this category",
      emptyNone: "No expenses yet",
      tryAnotherCategory: "Try another category.",
      addFirst: "Add the first expense",
      splitSummary: (mode: string, people: number) =>
        `${mode} · ${plural(people, "person", "people")}`,
    },
    form: {
      editTitle: "Edit expense",
      addTitle: "Add expense",
      description: "Who paid and how to split it.",
      expense: "Expense",
      expensePlaceholder: "For example: Two nights at a homestay",
      amount: (currency: string) => `Amount (${currency})`,
      paidBy: "Paid by",
      youSuffix: (name: string) => `${name} (you)`,
      dateTime: "Date and time",
      category: "Category",
      optional: "(optional)",
      other: "Other",
      otherCategory: "Other category",
      otherPlaceholder: "Name the category",
      splitMethod: "Split method",
      splitModes: { EQUAL: "Split equally", PERCENTAGE: "By percentage", CUSTOM: "By amount" },
      peopleSharing: "People sharing this expense",
      percentageFor: (name: string) => `Percentage for ${name}`,
      amountFor: (name: string) => `Amount for ${name}`,
      notSharing: "Not sharing",
      pickOne: "Pick at least one person",
      eachPays: (people: number) => `${plural(people, "person", "people")} · each pays`,
      percentagesOk: "Percentages add up",
      percentagesBad: "Percentages must add up to 100%",
      amountsOk: "Amounts add up",
      amountsBad: (amount: string) => `Amounts must add up to ${amount}`,
      selectOne: "Select at least one person to share this expense.",
      deleteExpense: "Delete expense",
      cancel: "Cancel",
      saving: "Saving…",
      saveChanges: "Save changes",
      saveExpense: "Save expense",
      scanReceipt: "Scan a receipt",
      scanning: "Reading the receipt…",
      scanHint: "The photo is sent to Google Gemini to read it. TripShare does not keep the photo.",
      scanFilled: "Filled in from the receipt. Check every field before saving.",
      scanNothing: "Nothing could be read from this receipt. Fill the fields in yourself.",
      scanOtherCurrency: (amount: string) =>
        `The receipt shows ${amount}. Enter the amount in the trip currency yourself.`,
      scanPhotoUnsupported: "This photo could not be opened. Try a JPEG or PNG photo.",
    },
    csv: {
      date: "Date",
      description: "Description",
      category: "Category",
      paidBy: "Paid by",
      amount: "Amount",
      currency: "Currency",
      split: "Split",
      share: (name: string) => `Share: ${name}`,
    },
    categories: {
      food: "Food",
      stay: "Stay",
      transport: "Transport",
      activities: "Activities",
      shopping: "Shopping",
    },
    item: {
      paid: "paid",
      viewSplit: "View split",
      editExpense: (title: string) => `Edit expense ${title}`,
    },
    settle: {
      suggestedTransfers: "Suggested transfers",
      simplified: (direct: number, simplified: number) =>
        `Simplified from ${plural(direct, "direct debt")} to ${plural(simplified, "transfer")}`,
      tickHint: "Tick a transfer once paid.",
      copySummary: "Copy summary",
      copySummaryHint: "Copy who pays whom as text for the group chat.",
      summaryHeading: (trip: string) => `Who pays whom · ${trip}`,
      summaryFooter: "Tick each transfer in TripShare once it is paid.",
      summaryCopied: "Summary copied. Paste it into the group chat.",
      summaryFailed: "Could not copy the summary.",
      remind: "Remind",
      remindLabel: (from: string, amount: string) => `Remind ${from} to pay ${amount}`,
      reminded: (from: string) => `Reminder sent to ${from}.`,
      remindFailed: "Could not send the reminder. Try again.",
      stamp: (simplified: number, direct: number) => `${simplified} transfers, not ${direct}`,
      onlyParties: (from: string, to: string) => `Only ${from} or ${to} can mark this`,
      markPaid: (from: string, to: string, amount: string) =>
        `Mark ${from} pays ${to} ${amount} as paid`,
      pays: "pays",
      allPaidUp: "All paid up",
      allSettled: "All settled",
      paidHeading: "Paid",
      payments: (count: number) => plural(count, "payment"),
      paidTo: (from: string, to: string) => `${from} paid ${to}`,
      markedBy: (name: string) => `Marked by ${name}`,
      undoLabel: (from: string, to: string, amount: string) => `Undo ${from} paid ${to} ${amount}`,
      undo: "Undo",
      settlementChanged: "Balances changed. Please check the transfers again.",
      paymentGone: "This payment was already removed.",
      markFailed: "Could not mark the transfer as paid. Try again.",
      undoFailed: "Could not undo the payment. Try again.",
      vietqr: "Pay by VietQR",
      vietqrLabel: (to: string, amount: string) => `Pay ${to} ${amount} by VietQR`,
      vietqrTitle: (to: string) => `Pay ${to} by VietQR`,
      vietqrDescription:
        "Scan with your banking app. The amount and the note are already filled in.",
      vietqrLoading: "Loading the account…",
      vietqrFailed: "Could not load the account. Try again.",
      vietqrNoAccount: (to: string) =>
        `${to} has not added a payee account yet. Ask them to add one in Profile.`,
      vietqrImage: (to: string) => `VietQR code to pay ${to}`,
      bank: "Bank",
      accountNumber: "Account number",
      accountName: "Account holder",
      amount: "Amount",
      memo: "Note",
      copyAccount: "Copy account number",
      copied: "Copied",
      iPaid: "I have paid",
      close: "Close",
    },
    insights: {
      budgetHeading: "Budget",
      budgetNone: "No budget yet.",
      budgetNoneOwner: "Set a budget to see how much is left.",
      setBudget: "Set budget",
      editBudget: "Edit budget",
      budgetLabel: (currency: string) => `Trip budget (${currency})`,
      saveBudget: "Save budget",
      clearBudget: "Remove budget",
      cancel: "Cancel",
      spentOf: (spent: string, budget: string) => `${spent} of ${budget}`,
      left: (amount: string) => `${amount} left`,
      over: (amount: string) => `${amount} over budget`,
      percentUsed: (percent: number) => `${percent}% used`,
      perPersonPerDay: (amount: string) => `About ${amount} per person per day left`,
      budgetSaved: "Budget saved.",
      budgetError: "Could not save the budget.",
      budgetInvalid: "Enter an amount above zero.",
      dailyHeading: "Spending by day",
      dailyEmpty: "No spending on trip days yet.",
      dailyOutside: (amount: string) => `${amount} dated outside the trip`,
      dailyBar: (day: string, amount: string) => `${day}: ${amount}`,
      peopleHeading: "Who paid, who used",
      paid: "Paid",
      used: "Used",
      peopleEmpty: "No expenses yet.",
    },
    errors: {
      requestFailed: (status: number) => `Could not complete the request (${status}).`,
      update: "Could not update expenses.",
      save: "Could not save the expense.",
      remove: "Could not delete the expense.",
    },
  },
  {
    page: {
      metaTitle: "Chi tiêu · TripShare",
      loading: "Đang tải chi tiêu…",
      traveler: "Du khách",
      member: "Thành viên",
      unsupportedTitle: (currency) => `Chưa hỗ trợ chi tiêu bằng ${currency}`,
      unsupportedBody: "Chủ chuyến đi có thể đổi đơn vị tiền của chuyến đi.",
    },
    names: {
      formerMember: "Thành viên cũ",
      left: (name) => `${name} (đã rời)`,
    },
    dashboard: {
      heading: "Chi tiêu chung",
      groupTotal: "Tổng cả nhóm",
      recorded: (count) => `Đã ghi ${count} khoản chi`,
      addExpense: "Thêm khoản chi",
      yourShare: "Phần của bạn",
      youOwe: "Bạn còn nợ",
      youAreOwed: "Bạn sẽ nhận lại",
      everythingSettled: "Đã thanh toán xong",
      retry: "Thử lại",
      updating: "Đang cập nhật chi tiêu…",
      balancesAside: "Số dư và gợi ý chuyển tiền",
      groupBalances: "Số dư của nhóm",
      people: (count) => `${count} người`,
      you: "Bạn",
      owes: "Còn nợ",
      settled: "Đã xong",
      isOwed: "Sẽ nhận lại",
      spendingByCategory: "Chi tiêu theo danh mục",
      noCategories: "Chưa có danh mục nào",
      expensesHeading: "Các khoản chi",
      exportCsv: "Xuất CSV",
      exportCsvHint: "Tải mọi khoản chi về dạng bảng tính (Excel, Google Sheets).",
      filterByCategory: "Lọc theo danh mục",
      all: (count) => `Tất cả (${count})`,
      emptyInCategory: "Không có khoản chi nào trong danh mục này",
      emptyNone: "Chưa có khoản chi nào",
      tryAnotherCategory: "Thử danh mục khác.",
      addFirst: "Thêm khoản chi đầu tiên",
      splitSummary: (mode, people) => `${mode} · ${people} người`,
    },
    form: {
      editTitle: "Sửa khoản chi",
      addTitle: "Thêm khoản chi",
      description: "Ai trả và chia thế nào.",
      expense: "Khoản chi",
      expensePlaceholder: "Ví dụ: Hai đêm ở homestay",
      amount: (currency) => `Số tiền (${currency})`,
      paidBy: "Người trả",
      youSuffix: (name) => `${name} (bạn)`,
      dateTime: "Ngày và giờ",
      category: "Danh mục",
      optional: "(không bắt buộc)",
      other: "Khác",
      otherCategory: "Danh mục khác",
      otherPlaceholder: "Đặt tên danh mục",
      splitMethod: "Cách chia",
      splitModes: { EQUAL: "Chia đều", PERCENTAGE: "Theo phần trăm", CUSTOM: "Theo số tiền" },
      peopleSharing: "Người cùng chia khoản chi này",
      percentageFor: (name) => `Phần trăm của ${name}`,
      amountFor: (name) => `Số tiền của ${name}`,
      notSharing: "Không chia",
      pickOne: "Chọn ít nhất một người",
      eachPays: (people) => `${people} người · mỗi người trả`,
      percentagesOk: "Phần trăm đã đủ 100%",
      percentagesBad: "Tổng phần trăm phải bằng 100%",
      amountsOk: "Số tiền đã khớp",
      amountsBad: (amount) => `Tổng số tiền phải bằng ${amount}`,
      selectOne: "Chọn ít nhất một người để chia khoản chi này.",
      deleteExpense: "Xóa khoản chi",
      cancel: "Hủy",
      saving: "Đang lưu…",
      saveChanges: "Lưu thay đổi",
      saveExpense: "Lưu khoản chi",
      scanReceipt: "Quét hoá đơn",
      scanning: "Đang đọc hoá đơn…",
      scanHint: "Ảnh được gửi tới Google Gemini để đọc. TripShare không lưu ảnh.",
      scanFilled: "Đã điền từ hoá đơn. Kiểm tra lại từng ô trước khi lưu.",
      scanNothing: "Không đọc được gì từ hoá đơn này. Bạn hãy tự điền.",
      scanOtherCurrency: (amount) =>
        `Hoá đơn ghi ${amount}. Hãy tự nhập số tiền theo đơn vị của chuyến đi.`,
      scanPhotoUnsupported: "Không mở được ảnh này. Thử ảnh JPEG hoặc PNG.",
    },
    csv: {
      date: "Ngày",
      description: "Mô tả",
      category: "Danh mục",
      paidBy: "Người trả",
      amount: "Số tiền",
      currency: "Đơn vị tiền",
      split: "Cách chia",
      share: (name) => `Phần của ${name}`,
    },
    categories: {
      food: "Ăn uống",
      stay: "Lưu trú",
      transport: "Di chuyển",
      activities: "Hoạt động",
      shopping: "Mua sắm",
    },
    item: {
      paid: "đã trả",
      viewSplit: "Xem cách chia",
      editExpense: (title) => `Sửa khoản chi ${title}`,
    },
    settle: {
      suggestedTransfers: "Gợi ý chuyển tiền",
      simplified: (direct, simplified) =>
        `Rút gọn từ ${direct} khoản nợ trực tiếp còn ${simplified} lần chuyển tiền`,
      tickHint: "Đánh dấu một khoản khi đã trả.",
      copySummary: "Sao chép tóm tắt",
      copySummaryHint: "Sao chép ai trả cho ai dạng chữ để gửi vào nhóm chat.",
      summaryHeading: (trip) => `Ai trả cho ai · ${trip}`,
      summaryFooter: "Trả xong nhớ đánh dấu trên TripShare nhé.",
      summaryCopied: "Đã sao chép tóm tắt. Dán vào nhóm chat nhé.",
      summaryFailed: "Không sao chép được tóm tắt.",
      remind: "Nhắc",
      remindLabel: (from, amount) => `Nhắc ${from} trả ${amount}`,
      reminded: (from) => `Đã nhắc ${from}.`,
      remindFailed: "Không gửi được lời nhắc. Thử lại nhé.",
      stamp: (simplified, direct) => `${simplified} lần chuyển, không phải ${direct}`,
      onlyParties: (from, to) => `Chỉ ${from} hoặc ${to} được đánh dấu khoản này`,
      markPaid: (from, to, amount) => `Đánh dấu ${from} đã trả ${to} ${amount}`,
      pays: "trả cho",
      allPaidUp: "Đã trả hết",
      allSettled: "Đã thanh toán xong",
      paidHeading: "Đã trả",
      payments: (count) => `${count} lần trả`,
      paidTo: (from, to) => `${from} đã trả ${to}`,
      markedBy: (name) => `${name} đánh dấu`,
      undoLabel: (from, to, amount) => `Hoàn tác: ${from} đã trả ${to} ${amount}`,
      undo: "Hoàn tác",
      settlementChanged: "Số dư đã thay đổi. Vui lòng kiểm tra lại các khoản chuyển.",
      paymentGone: "Khoản đã trả này đã được xóa trước đó.",
      markFailed: "Không đánh dấu được khoản này là đã trả. Hãy thử lại.",
      undoFailed: "Không hoàn tác được. Hãy thử lại.",
      vietqr: "Chuyển khoản VietQR",
      vietqrLabel: (to, amount) => `Chuyển ${amount} cho ${to} bằng VietQR`,
      vietqrTitle: (to) => `Chuyển tiền cho ${to}`,
      vietqrDescription: "Quét bằng app ngân hàng. Số tiền và nội dung đã được điền sẵn.",
      vietqrLoading: "Đang tải tài khoản…",
      vietqrFailed: "Không tải được tài khoản. Hãy thử lại.",
      vietqrNoAccount: (to) =>
        `${to} chưa thêm tài khoản nhận tiền. Nhắc họ thêm trong trang Hồ sơ.`,
      vietqrImage: (to) => `Mã VietQR chuyển tiền cho ${to}`,
      bank: "Ngân hàng",
      accountNumber: "Số tài khoản",
      accountName: "Chủ tài khoản",
      amount: "Số tiền",
      memo: "Nội dung",
      copyAccount: "Sao chép số tài khoản",
      copied: "Đã sao chép",
      iPaid: "Tôi đã chuyển",
      close: "Đóng",
    },
    insights: {
      budgetHeading: "Ngân sách",
      budgetNone: "Chưa có ngân sách.",
      budgetNoneOwner: "Đặt ngân sách để xem còn lại bao nhiêu.",
      setBudget: "Đặt ngân sách",
      editBudget: "Sửa ngân sách",
      budgetLabel: (currency) => `Ngân sách chuyến đi (${currency})`,
      saveBudget: "Lưu ngân sách",
      clearBudget: "Bỏ ngân sách",
      cancel: "Hủy",
      spentOf: (spent, budget) => `${spent} / ${budget}`,
      left: (amount) => `Còn ${amount}`,
      over: (amount) => `Vượt ${amount}`,
      percentUsed: (percent) => `Đã dùng ${percent}%`,
      perPersonPerDay: (amount) => `Còn khoảng ${amount} mỗi người mỗi ngày`,
      budgetSaved: "Đã lưu ngân sách.",
      budgetError: "Không lưu được ngân sách.",
      budgetInvalid: "Nhập số tiền lớn hơn 0.",
      dailyHeading: "Chi tiêu theo ngày",
      dailyEmpty: "Chưa có khoản chi nào trong các ngày của chuyến đi.",
      dailyOutside: (amount) => `${amount} chi ngoài các ngày của chuyến đi`,
      dailyBar: (day, amount) => `${day}: ${amount}`,
      peopleHeading: "Ai trả, ai dùng",
      paid: "Đã trả",
      used: "Đã dùng",
      peopleEmpty: "Chưa có khoản chi nào.",
    },
    errors: {
      requestFailed: (status) => `Không thực hiện được yêu cầu (${status}).`,
      update: "Không cập nhật được chi tiêu.",
      save: "Không lưu được khoản chi.",
      remove: "Không xóa được khoản chi.",
    },
  },
);

export type ExpenseText = Shape<typeof expenseMessages.en>;

// Plan 39 J-D6: Vietnamese text for the API error codes this UI can receive. English keeps the
// server's message (unchanged behaviour); unknown codes keep it in every locale.
const VI_API_ERRORS: Readonly<Record<string, string>> = {
  INVALID_SPLIT: "Cách chia chưa hợp lệ. Kiểm tra người cùng chia và số tiền.",
  INVALID_AMOUNT: "Số tiền chưa hợp lệ.",
  UNSUPPORTED_EXPENSE_CURRENCY: "Chưa hỗ trợ chi tiêu bằng đơn vị tiền này.",
  EXPENSE_NOT_FOUND: "Không tìm thấy khoản chi. Có thể khoản chi đã bị xóa.",
  NOT_RESOURCE_OWNER: "Chỉ người tạo khoản chi mới sửa hoặc xóa được.",
  FORBIDDEN: "Bạn không có quyền làm việc này.",
  RECEIPT_IMAGE_INVALID: "Hãy dùng ảnh JPEG hoặc WebP chụp hoá đơn.",
  RECEIPT_UNREADABLE: "Không đọc được hoá đơn. Thử chụp rõ hơn hoặc tự điền.",
  AI_UNAVAILABLE: "Tính năng đọc hoá đơn đang tạm nghỉ. Thử lại sau.",
  TRIP_NOT_FOUND: "Không tìm thấy chuyến đi.",
  VIETQR_VND_ONLY: "Chỉ chuyến đi tính bằng VND mới chuyển khoản VietQR được.",
  TRANSFER_NOT_FOUND: "Bạn không còn nợ người này trong chuyến đi.",
  REMINDER_TOO_SOON: "Hôm nay bạn đã nhắc người này rồi. Mai thử lại nhé.",
  AUTH_REQUIRED: "Vui lòng đăng nhập lại.",
  ACCOUNT_DISABLED: "Tài khoản này đã bị khóa.",
  VALIDATION_ERROR: "Một số thông tin chưa hợp lệ. Kiểm tra lại rồi thử lại.",
  RATE_LIMITED: "Bạn thao tác quá nhanh. Đợi một chút rồi thử lại.",
  INTERNAL_ERROR: "Đã xảy ra lỗi. Vui lòng thử lại.",
};

/** Client text for an API error: Vietnamese for known codes, otherwise the server's message. */
/** Thông báo lỗi chi phí theo ngôn ngữ. */
export function expenseApiErrorText(
  locale: Locale,
  code: string | undefined,
  message: string,
): string {
  if (locale === "en" || !code) return message;
  return VI_API_ERRORS[code] ?? message;
}

const PRESET_KEYS = ["food", "stay", "transport", "activities", "shopping"] as const;
type PresetKey = (typeof PRESET_KEYS)[number];

/** Stored category values the dialog offers as quick picks; these are never translated. */
export const CATEGORY_PRESETS: readonly string[] = EXPENSE_CATEGORY_PRESETS;

/** Tìm khóa của loại chi phí có sẵn. */
function presetKey(category: string): PresetKey | undefined {
  const key = category.trim().toLowerCase();
  if (key === "accommodation") return "stay";
  return PRESET_KEYS.find((preset) => preset === key);
}

/**
 * A stored category as shown to the reader. Display only: the stored value is never changed.
 * English shows the stored text as before; Vietnamese names the preset categories.
 */
/** Tên loại chi phí theo ngôn ngữ. */
export function categoryLabel(locale: Locale, category: string): string {
  if (locale === "en") return category;
  const key = presetKey(category);
  return key ? expenseMessages[locale].categories[key] : category;
}

/**
 * Plan 37 H-D3 labels come from the server in English ("{name} (left)", "Former member",
 * "Traveler"). For Vietnamese, rebuild them: current members from the member list, everyone
 * else (a former member) from the server's label. English is returned unchanged.
 */
/** Đổi tên người dùng theo ngôn ngữ (thành viên cũ). */
export function localizeExpenseNames(
  locale: Locale,
  names: Record<string, string>,
  members: ReadonlyArray<{ userId: string; label: string | null }>,
): Record<string, string> {
  if (locale === "en") return names;
  const t = expenseMessages[locale];
  const current = new Map(members.map((member) => [member.userId, member.label]));
  const suffix = " (left)";
  return Object.fromEntries(
    Object.entries(names).map(([userId, name]) => {
      if (current.has(userId)) return [userId, current.get(userId) ?? t.page.traveler];
      if (name === "Former member") return [userId, t.names.formerMember];
      if (name.endsWith(suffix)) return [userId, t.names.left(name.slice(0, -suffix.length))];
      return [userId, name];
    }),
  );
}
