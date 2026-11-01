# AI-01 — Bản nháp lịch trình bằng AI (plan draft)

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Tính năng: người dùng nhập điểm đến, số ngày, sở thích → AI lập bản nháp lịch trình theo ngày → xem trên bản đồ → tạo Trip từ bản nháp.
- Nhà cung cấp: lớp `AiProvider` kiểu OpenAI-compatible; mặc định Gemini `gemini-3.5-flash-lite` (free tier, D12 chỉ dùng free tier); `AI_PROVIDER` đổi được. Đầu ra `json_schema` + zod, thử lại 1 lần; `AI_SDK_MAX_RETRIES=0`.
- Định vị địa điểm: Photon (geocoder công khai), từng điểm một, cách nhau 500 ms; hạn `DRAFT_DEADLINE` 270 s; 3 lần lỗi liên tiếp thì dừng.
- Giới hạn: rate limit `planDraft*` (xem `src/shared/http/rate-limit.ts`); khóa người dùng bị chặn không tăng bộ đếm toàn cục.
- Trạng thái: **xong và đã merge `main`** (V1 PASS, E1 lần 3 đạt). Kết quả từng task ở §10; việc còn mở ở "Còn mở sau AI-01".
- Code: `src/modules/community/{domain/plan-draft.ts,server/{ai-client,plan-draft-service,plan-draft-prompt,plan-draft-trip-service}.ts}`, UI `community/ui/draft/`.

- Task family: AI-01. User cho bắt đầu O1 ngày 2026-10-25, trước M9 R1, trên nhánh riêng `ai/ai-01` (worktree `D:/tripshare-worktrees/ai-01`, từ `main` @ `883b593`); merge vào `main` chỉ sau R1, vì M9 vẫn đang đóng băng tính năng.
- Status: **FROZEN 2026-10-25** (user chốt plan). Lịch sử: DRAFT; sửa lần 1 cùng ngày (bỏ nhà cung cấp đắt tiền, chuyển sang lớp trừu tượng OpenAI-compatible); sửa lần 2 cùng ngày (chỉ free tier (D12), câu D9, biến `AI_PROVIDER`, D2 100/ngày toàn hệ thống, chốt 1 lần gọi lại). Task Contracts: `docs/agents/tasks/ai-01-contracts.md`.
- **Tiến độ (2026-10-27): xong trên nhánh `ai/ai-01`** — O1, B1, B2, F1, E1 (lần 3 đạt), B2-R1, V1 **PASS**, O2 (docs). 2026-10-27: user đã thêm `AI_API_KEY` vào Vercel Production và quyết định merge vào `main` **trước** M9 R1 (khác kế hoạch ban đầu "sau R1"); R1 smoke kiểm cả AI-01. Còn lại: smoke AI-01 trên production (§9 O2). Chi tiết: §10.
- Owner: Orchestrator. Thực hiện bởi `backend` / `frontend` agent theo Task Contract, `verifier` cuối đợt.
- Nhãn: **[Đã xác minh trong repo]** = đọc từ file ở `main` @ `246619a`; **[Khuyến nghị]** = đề xuất của Orchestrator; **cần xác minh** = thông tin nhà cung cấp (giá, hạn mức, tính năng) phải kiểm lại tài liệu chính thức trước khi chốt.
- Ước lượng: O1 0,5–1 ngày (gồm tra giá và kiểm nhà cung cấp mặc định), B1 1–1,5 ngày, B2 2,5–3,5 ngày (thêm lớp provider và lần gọi lại), F1 2–3 ngày, E1 (đánh giá prompt trên ≥ 2 model) 1,5–2 ngày, V1 + O2 1 ngày. Tuần tự ~9–12 ngày; chạy B1 ∥ B2 ∥ F1 thì ~6–8 ngày.

## 1. Mục tiêu và phạm vi

**Mục tiêu:** người dùng nhập điểm đến, số ngày và sở thích; AI lập một bản nháp lịch trình theo từng ngày. Người dùng xem bản nháp trên bản đồ, rồi bấm một nút để tạo Trip mới từ bản nháp và sửa tiếp như mọi Trip khác.

**Trong phạm vi:**

- form yêu cầu có cấu trúc (điểm đến, số ngày, sở thích, nhịp độ, ngân sách, nhóm đi, ghi chú tự do);
- một lần gọi AI (tối đa thêm 1 lần gọi lại khi JSON lỗi) qua giao diện OpenAI-compatible, trả JSON được kiểm bằng zod;
- lớp trừu tượng `AiProvider` để đổi nhà cung cấp chỉ bằng biến môi trường;
- tra tọa độ mọi địa điểm qua Photon (đã có), bỏ địa điểm không tìm thấy hoặc nằm ngoài vùng điểm đến;
- trang xem trước bản nháp (danh sách ngày + bản đồ) và nút "Tạo lại";
- tạo Trip từ bản nháp, dùng chung code tạo Trip với luồng clone public plan;
- giới hạn số lần gọi theo người dùng và tổng theo ngày; tắt hẳn khi không có API key;
- test với `AiProvider` được mock; một bộ đánh giá prompt chạy tay.

**Ngoài phạm vi:** chatbot hỏi đáp; AI đọc hoặc sửa Trip đã có (gợi ý trong Plan đang mở); lưu lịch sử bản nháp; streaming từng ngày; giờ mở cửa, giá vé, thời tiết; route optimization (bỏ, xem D10); embedding, vector store, RAG; tự động chuyển sang nhà cung cấp dự phòng khi nhà cung cấp chính lỗi.

## 2. Quyết định

Đã chốt (user, 2026-10-25):

- không dùng nhà cung cấp đắt tiền; dùng package `openai` với `baseURL` cấu hình được; interface `AiProvider`; mặc định dòng Flash-Lite của Gemini, tên model và giá lấy ở O1 từ trang giá chính thức;
- biến tùy chọn `AI_PROVIDER` (`gemini` | `openai` | `deepseek` | `groq` | `custom`, mặc định `gemini`) chọn chế độ JSON (`json_schema` hay `json_object`), bảng tham số theo nhà cung cấp (`max_tokens`/`max_completion_tokens`, `temperature`, mức reasoning) và giá trị mặc định của `AI_BASE_URL`; cùng với `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` là 4 biến `AI_*`;
- D2: 5 bản nháp/giờ và 15/ngày mỗi user, 100/ngày toàn hệ thống;
- D9: câu thông báo ở hàng D9;
- D12: chỉ dùng free tier;
- JSON/zod lỗi → gọi lại tối đa 1 lần, không tính thêm lượt rate limit (§5.2).

| # | Câu hỏi | Khuyến nghị | Lý do |
|---|---|---|---|
| D1 | Nhà cung cấp và model | [Khuyến nghị] Gemini dòng Flash-Lite qua endpoint OpenAI-compatible của Google. **Kết quả O1 (2026-10-25):** mặc định `gemini-3.5-flash-lite`. Flash-Lite rẻ nhất trên trang giá là `gemini-2.5-flash-lite`, nhưng Google đang giới hạn dòng 2.5 cho người đã dùng trước đó và khuyên project mới dùng 3.5 Flash-Lite. `gemini-3.1-flash-lite` rẻ hơn 3.5, nhưng có thể bị tắt sớm nhất ngày 2027-05-07. Cả hai đều miễn phí trên free tier (§7). Ứng viên so ở E1 (GPT-5 nano đã deprecated nên thay bằng `gpt-5.4-nano`; "DeepSeek chat" nay là `deepseek-flash`): `gemini-3.1-flash-lite`, `gemini-3.8-flash` (cao hơn một bậc), `openai/gpt-oss-20b` qua Groq (free), `deepseek-flash`, `gpt-5.4-nano`. Chọn cuối sau E1 theo chỉ số §5.5 và chi phí thực | Mọi ứng viên đều gọi được qua cùng một client OpenAI-compatible; đổi bằng `AI_PROVIDER` + `AI_MODEL` (và `AI_BASE_URL` khi khác mặc định), không sửa code |
| D2 | Giới hạn | **Đã chốt:** 5 bản nháp/giờ và 15/ngày mỗi user; tổng 100/ngày toàn hệ thống. O1 so với hạn mức free thực tế (tính cả lần gọi lại: 100 bản nháp có thể tốn tới 200 request) và hạ thêm nếu hạn mức thấp hơn (§7). **Kết quả O1:** Google không công bố con số free tier; RPM/TPM/RPD chỉ xem được trong AI Studio theo từng project (§7). User đọc trong AI Studio (2026-10-25) cho `gemini-3.5-flash-lite`: **RPD 500**. 100 bản nháp × tối đa 2 request = 200 ≤ 500, nên **không cần hạ D2**; phần dư dùng cho dev, E1 và smoke trên cùng project | Chặn lạm dụng và giữ trong hạn mức free; dùng lại bảng `RateLimitBucket` của M9-B2, không cần migration |
| D3 | Số ngày tối đa | 1–7 ngày | Trip không có giới hạn số ngày, nhưng output dài làm chậm, dễ chạm `max_tokens` và tăng lỗi JSON ở model nhỏ; E1 có ca 7 ngày để kiểm |
| D4 | Ngôn ngữ nội dung bản nháp | Tiếng Việt; `name` giữ tên địa phương để hiển thị, `searchQuery` dùng dạng Latin/tiếng Anh + tên thành phố | 10 plan mẫu (B7) đều tiếng Việt; Photon tìm tốt hơn với tên Latin ở Tokyo, Seoul, Bangkok (cần xác minh ở E1); giao diện app vẫn tiếng Anh như hiện tại |
| D5 | Lưu bản nháp vào DB? | Không lưu | Không cần migration. Bản nháp nằm ở client; khi tạo Trip, server kiểm lại toàn bộ. Client sửa bản nháp cũng chỉ tạo ra Trip mà họ vốn tự tạo tay được |
| D6 | Đặt code ở module nào | `community` | `community` đã có snapshot DTO, schema và code tạo Trip từ snapshot, và được phép phụ thuộc `planning` (Photon). Tạo module mới (`assistant`) phải sửa `eslint.config.mjs` và thứ hạng module trong `AGENTS.md` |
| D7 | Lối vào | Trang `/trips/new/draft`, nút "Plan with AI" ở `/trips/new` và ở trạng thái My Trips trống | Không đổi navbar toàn cục (shared layout) |
| D8 | Dependency | Thêm `openai`, pin phiên bản chính xác | Repo chỉ thêm dependency khi có Task Contract; một SDK dùng được cho mọi nhà cung cấp OpenAI-compatible, có sẵn lớp lỗi typed (`RateLimitError`, `APIConnectionError`, `APIError`) và timeout/retry |
| D9 | Thông báo riêng tư | **Đã chốt:** dòng chữ dưới form: "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note." | Nội dung ghi chú tự do đi ra bên thứ ba; bản nháp không dùng dữ liệu Trip riêng tư nào. Đã xác minh 2026-10-25 (Gemini API Additional Terms, hiệu lực 2026-03-23): với Unpaid Services, Google dùng nội dung gửi lên và câu trả lời để cải thiện sản phẩm, người duyệt có thể đọc input/output, và điều khoản ghi "Do not submit sensitive, confidential, or personal information to the Unpaid Services"; câu D9 khớp với điều này. Khi bật paid tier (D12) thì sửa lại câu, bỏ phần "which may use it to improve its models"; khi đổi `AI_PROVIDER` thì sửa tên nhà cung cấp trong câu |
| D10 | Bỏ route optimization | Xóa mục "v1 Stretch" ở `docs/01` và M10 ở plan 12; thay bằng AI-01 | Quyết định của user 2026-10-25 |
| D11 | (đã bỏ) | — | — |
| D12 | Free tier hay paid tier | **Đã chốt:** hiện chỉ dùng free tier của nhà cung cấp AI (demo đồ án), không bật thanh toán. Bật paid tier sau là tùy chọn và chỉ là cấu hình phía nhà cung cấp, không sửa code | Paid khác free ở ba điểm: (1) hạn mức cao hơn; (2) điều khoản dữ liệu: free bị dùng để cải thiện sản phẩm, paid thì không (Google chỉ lưu log có thời hạn để phát hiện vi phạm) — đã xác minh 2026-10-25; (3) phải gắn thanh toán. **Cách bật cho Gemini (trang Billing, cập nhật 2026-09-28):** trong AI Studio, trang API keys/Projects, bấm "Set up billing" cho project; liên kết một Cloud Billing account và nạp trước tối thiểu 5 USD (Prepay). Key không có cài đặt billing riêng mà "inherit the tier limits and billing status of the project", nên key hiện có dùng tiếp được; trang không nói rõ "không cần tạo lại". Trang không mô tả budget alert; thay vào đó có spend cap theo project (Experimental) và trần theo tier của billing account. Khi số dư Prepay về 0, mọi key của các project gắn với billing account đó lỗi 402. Khi bật thì sửa câu D9 và có thể nâng D2 |

User cũng cần: lấy API key ở Google AI Studio (hoặc nhà cung cấp đã chọn ở D1); thêm `AI_API_KEY` (và `AI_PROVIDER`, `AI_BASE_URL`, `AI_MODEL` nếu khác mặc định) vào Vercel (Production) và `.env.local`.

## 3. Hiện trạng có thể dùng lại

[Đã xác minh trong repo]

- **Snapshot:** `PublicPlanSnapshotV1` (`src/modules/community/domain/dto.ts`) gồm `places[]` (key `place_N`, tên, địa chỉ, tọa độ, category) và `days[]` (dayIndex, notes, items có `placeKey`, `order`, `startTime` `HH:mm`, `notes`), cùng `notes` toàn trip (≤ 4000). Schema zod: `publicPlanSnapshotV1Schema` (`community/domain/validation.ts`); `items` của một ngày được phép rỗng.
- **Tạo Trip từ snapshot:** `clonePublicPlan` (`community/server/clone-plan-service.ts`) trong một transaction tạo Trip, `TripMember` OWNER, `Place`, `Itinerary` + items, và `YjsDocument` (`encodePlanDocument`). AI-01 tách phần này thành hàm dùng chung (B1).
- **Hiển thị snapshot:** `PublicPlanDetail` và `PublicPlanMap` (`community/ui/detail/`) render ngày + bản đồ từ `plan.snapshot`; hiện nhận cả `PublicPlanDetailDto` (tác giả, ngày publish), nên cần tách phần thân (F1).
- **Photon:** `place-search-service.ts` (`planning/server`) có `mapPhotonResponse`, timeout 5 s, Data Cache 1 ngày, bias theo `lat/lon`. `searchPlaces` bắt buộc quyền vào một Trip, nên cần thêm hàm tra cứu không gắn Trip (B2). `mapPhotonFeature` hiện bỏ qua thuộc tính `extent` của feature; §5.4 cần nó cho điểm đến.
- **Rate limit:** `consumeRateLimit` / `enforceRateLimits` + `RATE_LIMITS` (`src/shared/http/rate-limit.ts`), cửa sổ cố định, thêm rule không cần migration.
- **Env:** pattern biến tùy chọn `optionalNonEmptyString` (`src/shared/env/schema.ts`); thiếu Google OAuth thì ẩn nút. AI-01 làm giống vậy.
- **Route:** POST dùng `assertSameOrigin` + `requireApiUser` + `parseJsonBody` + `errorResponse` (ví dụ `public-plans/[publicPlanId]/clone/route.ts`).

## 4. Luồng hoạt động

```text
Form (/trips/new/draft)
  → POST /api/v1/plan-drafts
      1. kiểm user ACTIVE, same-origin, rate limit (user/giờ, user/ngày, toàn hệ thống/ngày) — 1 lượt
      2. Photon: tra điểm đến → tâm (lat, lon) + extent. Không thấy → 422 DESTINATION_NOT_FOUND (chưa tốn tiền AI)
      3. AiProvider.generateJson(system, userJson, schema) → zod safeParse;
         lỗi JSON/zod → gọi lại tối đa 1 lần (không tính thêm lượt rate limit)
      4. Photon: tra từng địa điểm bằng searchQuery (bias theo tâm; từng request một, cách nhau ≥ 500 ms — sửa sau E1 lần 1)
      5. Bỏ địa điểm không tìm thấy hoặc ngoài vùng điểm đến (§5.4); gộp địa điểm trùng; đánh lại order
      6. Đổi sang PublicPlanSnapshotV1 + danh sách đã bỏ + ngày trống + độ phủ sở thích → PlanDraftDto
  ← 200 PlanDraftDto (không lưu DB)
Xem trước (ngày + bản đồ + "đã bỏ N địa điểm") → "Tạo lại" | "Sửa yêu cầu" | "Create trip"
  → POST /api/v1/plan-drafts/trips { draft.snapshot, title, destination, startDate, name?, currency }
      kiểm lại snapshot bằng schema + giới hạn → tạo Trip bằng hàm dùng chung với clone
  ← 201 TripDto → chuyển tới /trips/[id]/plan
```

Gọi AI chiếm khoảng 10% công việc. Phần còn lại là bước 2, 4, 5 (chống AI bịa địa điểm), trang xem trước, tạo Trip, giới hạn chi phí và test.

## 5. Làm sao để AI đề xuất đúng yêu cầu

Không có một mẹo duy nhất; độ chính xác đến từ năm lớp chồng lên nhau. Model giá rẻ biết ít hơn và ít ổn định hơn, nên lớp 3–5 càng quan trọng.

### 5.1 Đầu vào có cấu trúc thay vì một ô chữ tự do

`planDraftRequestSchema` (zod, `.strict()`):

| Trường | Kiểu | Ràng buộc |
|---|---|---|
| `destination` | string | trim, 2–120 ký tự |
| `days` | int | 1–7 (D3) |
| `interests` | enum[] | 1–5 giá trị từ: `food`, `cafe`, `nature`, `beach`, `history`, `culture`, `shopping`, `nightlife`, `photography`, `adventure`, `family` |
| `pace` | enum | `relaxed` (2–3 điểm/ngày), `balanced` (3–4), `packed` (5–6) |
| `budget` | enum | `budget`, `moderate`, `premium` |
| `group` | enum | `solo`, `couple`, `friends`, `family` |
| `note` | string? | ≤ 500 ký tự, ví dụ "không ăn hải sản, có trẻ nhỏ" |

Chọn từ danh sách giúp AI hiểu đúng ý, server kiểm được độ phủ, và việc so sánh kết quả khi đánh giá prompt dễ hơn.

### 5.2 Schema output dành riêng cho AI

AI không sinh tọa độ hay key; server tự gán. Schema zod `aiPlanDraftSchema` (JSON Schema gửi cho nhà cung cấp sinh bằng `z.toJSONSchema` của zod 4):

```ts
{
  title: string;                 // "3 ngày Đà Lạt: cafe và thiên nhiên"
  summary: string;               // 2–3 câu
  days: Array<{
    dayIndex: number;            // 1..N
    theme: string;               // "Trung tâm và hồ Xuân Hương"
    items: Array<{
      name: string;              // tên địa phương, để hiển thị: "浅草寺", "Hồ Xuân Hương"
      searchQuery: string;       // Latin/tiếng Anh + thành phố: "Senso-ji, Tokyo", "Ho Xuan Huong Lake, Da Lat"
      category: string;          // "cafe", "viewpoint", "restaurant", ...
      startTime: string | null;  // "HH:mm"
      durationMinutes: number;
      reason: string;            // vì sao hợp với yêu cầu, 1 câu
      interests: string[];       // sở thích nào điểm này phục vụ
    }>;
  }>;
  tips: string[];                // tối đa 5 lưu ý chung
}
```

Cách ép định dạng JSON:

- Dùng `response_format: { type: "json_schema", json_schema: { name, schema, strict: true } }` khi nhà cung cấp hỗ trợ (cần xác minh cho từng ứng viên D1 ở O1/E1).
- Nếu không hỗ trợ: `response_format: { type: "json_object" }` và mô tả schema bằng chữ trong system prompt (§5.3 luật 9).
- Trong mọi trường hợp, **luôn `safeParse` bằng zod**; ràng buộc mà JSON Schema của nhà cung cấp có thể không hỗ trợ (độ dài, regex, `minItems`) để ở bước zod.
- **Đã chốt:** JSON không parse được hoặc zod lỗi → gọi lại **tối đa 1 lần** với cùng prompt, kèm một tin nhắn ngắn nêu lỗi zod đầu tiên. Lượt gọi lại không tính thêm vào rate limit của user. Vẫn lỗi → 502 `AI_DRAFT_FAILED`.

### 5.3 System prompt rõ luật, kèm một ví dụ mẫu

File `src/modules/community/server/plan-draft-prompt.ts`, cố định (không chèn ngày giờ hay id). System prompt cố định vẫn có lợi vì nhiều nhà cung cấp tự cache phần đầu prompt lặp lại (cần xác minh cho từng nhà cung cấp); plan không làm gì thêm cho việc cache. Nội dung chính:

1. Vai trò: người lập lịch trình du lịch am hiểu địa phương, viết tiếng Việt (D4).
2. Đúng **N ngày**, `dayIndex` từ 1 tới N; số điểm mỗi ngày theo `pace`.
3. Chỉ chọn địa điểm **có thật, nổi tiếng, còn hoạt động**; không chắc thì chọn điểm nổi tiếng hơn; không bịa tên quán.
4. Các điểm trong cùng một ngày nằm gần nhau; sắp theo thứ tự đi hợp lý; bữa ăn đúng giờ (sáng 7–9h, trưa 11–13h, tối 18–20h).
5. Mỗi sở thích người dùng chọn xuất hiện ít nhất một lần trong cả chuyến; ghi rõ vào `interests`.
6. Tôn trọng `budget`, `group`, `note` (dị ứng, trẻ nhỏ, người lớn tuổi...). Nếu `note` mâu thuẫn với an toàn hoặc không liên quan tới du lịch thì bỏ qua phần đó.
7. `name` = tên địa phương như trên biển hiệu/bản đồ địa phương; `searchQuery` = tên dạng Latin hoặc tiếng Anh + tên thành phố (bắt buộc với điểm đến không dùng chữ Latin như Tokyo, Seoul, Bangkok).
8. **Chỉ trả về một object JSON**, không markdown, không code fence, không lời giải thích trước hay sau.
9. Nhắc lại cấu trúc schema §5.2 bằng chữ (tên trường, kiểu, ý nghĩa), vì model nhỏ làm theo tốt hơn khi schema có cả trong prompt.
10. Một ví dụ hoàn chỉnh (few-shot) lấy từ plan mẫu Đà Lạt của B7 (`scripts/sample-plans-data.mjs`), chuyển sang schema §5.2.

Yêu cầu của người dùng đi vào tin nhắn `user` dưới dạng JSON đã kiểm tra, không nằm trong system prompt.

### 5.4 Kiểm tra và neo vào dữ liệu thật phía server

- zod: số ngày đúng N, `dayIndex` liên tục, `startTime` đúng `HH:mm`, độ dài chuỗi theo giới hạn của `createPlaceSchema` (tên ≤ 160, category ≤ 80).
- Photon: mỗi item tra bằng `searchQuery` với bias tâm điểm đến; lấy kết quả đầu tiên. Không có kết quả thì thử lại một lần bằng `name`. Vẫn không thấy → `NOT_FOUND`.
- Vùng điểm đến — [Khuyến nghị], chốt sau E1: không dùng một hằng số 60 km cứng. Bán kính = nửa đường chéo của `extent` (bounding box) mà Photon trả cho điểm đến + một khoảng đệm, với sàn và trần cấu hình được (giá trị đầu để đo: sàn 30 km, đệm 20 km, trần 150 km). Điểm đến không có `extent` (cần xác minh Photon trả `extent` cho loại kết quả nào) dùng sàn. Chuyến theo vùng (Hà Giang, Hakone) được nới nhờ `extent` của tỉnh/vùng; E1 đo tỷ lệ bị loại oan. Ngoài bán kính → `TOO_FAR`.
- Ngưỡng thất bại — [Khuyến nghị], chốt sau E1: chỉ trả 502 `AI_DRAFT_FAILED` khi tổng số item còn lại < 50% số item AI đề xuất. Ngày bị lọc hết **không** tự động 502: ngày đó giữ trong snapshot với `items` rỗng, được liệt kê trong `emptyDays` của DTO và UI cảnh báo. Không tự gọi lại AI vì lý do này (lần gọi lại ở §5.2 chỉ dành cho lỗi JSON/zod).
- Độ phủ: đếm số item cho từng sở thích đã chọn; sở thích nào bằng 0 thì UI hiện cảnh báo nhẹ.

### 5.5 Đo bằng bộ đánh giá trước khi bật cho người dùng (E1)

13 yêu cầu cố định: 12 điểm đến (Hà Nội, Hội An, Đà Lạt, Phú Quốc, Sa Pa, Huế, Cần Thơ, Hà Giang, Tokyo, Seoul, Bangkok, Paris; trộn số ngày, nhịp độ, sở thích, `note`) và 1 ca 7 ngày nhịp `packed` để kiểm giới hạn `max_tokens`. Script `scripts/eval-plan-draft.mjs` (chạy tay, dùng key free tier; hết hạn mức thì chạy tiếp hôm sau hoặc giảm số ca, không tự bật paid tier) gọi service thật, chạy trên **ít nhất 2 model** của D1, và in:

| Chỉ số | Ngưỡng đạt |
|---|---|
| Đúng số ngày | 100% |
| JSON hợp lệ ngay lần đầu / sau 1 lần gọi lại | ghi lại / 100% |
| Ca 7 ngày không bị cắt (`finish_reason` ≠ `length`) | đạt |
| Tỷ lệ địa điểm tra được trên Photon | ≥ 80% |
| Tỷ lệ bị `TOO_FAR` | ≤ 5% |
| Sở thích được phủ | ≥ 95% |
| Thời gian trung bình / tối đa | ghi lại, so với `maxDuration` |
| Token vào/ra trung bình (từ `usage`) và chi phí thực | ghi lại; dùng để chốt D1 và §7 |

Sửa prompt rồi chạy lại cho tới khi đạt; ghi kết quả từng lần (theo từng model) vào §10 của plan này.

## 6. Thiết kế chi tiết

### 6.1 Domain (`src/modules/community/domain/plan-draft.ts`, đóng băng ở O1)

- `planDraftRequestSchema` (§5.1), `aiPlanDraftSchema` (§5.2).
- `PlanDraftDto`:

```ts
interface PlanDraftDto {
  title: string;
  destination: string;          // tên đã chuẩn hóa từ Photon
  durationDays: number;
  snapshot: PublicPlanSnapshotV1;
  dropped: Array<{ dayIndex: number; name: string; reason: "NOT_FOUND" | "TOO_FAR" }>;
  emptyDays: number[];          // dayIndex của các ngày bị lọc hết item
  interestCoverage: Record<string, number>;
  generatedAt: string;
}
```

- `createTripFromDraftSchema`: `{ title (1–160), destination (1–120), snapshot: publicPlanSnapshotV1Schema, startDate, name?, currency }`. Thêm giới hạn: `days.length` 1–7, `places.length` ≤ 60, mỗi ngày ≤ 10 item, các ràng buộc key/order như `validateSnapshot` của clone.
- Hàm thuần `toSnapshot(aiDraft, geocoded)`: gán `place_N`, gộp địa điểm trùng (cùng tên + tọa độ làm tròn 4 chữ số), `order` liên tục, `notes` của item = `reason` + thời lượng, `notes` của ngày = `theme`, `notes` toàn trip = `summary` + `tips` (cắt ≤ 4000).
- Hàm thuần `distanceKm` (haversine), `regionRadiusKm(extent, config)`, `interestCoverage`.

**Đóng băng ở O1** (`plan-draft.ts`, commit baseline ở §10). Tên và khác biệt so với phác thảo trên:

| Phác thảo | Bản đóng băng | Ghi chú |
|---|---|---|
| mỗi ngày ≤ 10 item | `PLAN_DRAFT_MAX_ITEMS_PER_DAY = 8` | 7 ngày × 10 = 70 vượt trần 60 place; nhịp `packed` chỉ cần 5–6 điểm. 7 × 8 = 56 ≤ 60 |
| `toSnapshot`, `interestCoverage` | `buildPlanDraft(input)` → `{ draft: PlanDraftDto, proposedItemCount, keptItemCount }`; `isPlanDraftUsable(result)` cho ngưỡng 50% | Lọc `TOO_FAR` (theo `regionRadiusKm`) và tính độ phủ nằm trong `buildPlanDraft`; B2 chỉ truyền một `ItemGeocode` (`FOUND` / `NOT_FOUND`) cho mỗi item |
| zod `safeParse` ở service | `parseAiPlanDraft(value, request)` → `{ ok, draft }` / `{ ok: false, issue }` | Chỉ lỗi hình dạng, sai số ngày, ngày không có điểm là thất bại (→ gọi lại, `issue` là câu gửi kèm). Độ dài, `startTime` sai dạng, `durationMinutes` ngoài 15–720 được sửa tại chỗ; `dayIndex` đánh lại theo vị trí |
| `extent` của Photon | `GeoExtent { west, south, east, north }` | B2 đổi định dạng `extent` của Photon sang kiểu này (thứ tự phần tử của Photon cần xác minh khi làm B2) |
| JSON Schema | `aiPlanDraftJsonSchema()` (bỏ khóa `$schema`), `AI_PLAN_DRAFT_SCHEMA_NAME = "plan_draft"` | Mọi trường bắt buộc, `additionalProperties: false` (đủ điều kiện strict của Groq/OpenAI) |
| — | `planDraftSnapshotSchema` | Kiểm lại snapshot client gửi lên; ghi chú item ≤ 1000, ghi chú ngày ≤ 500 |
| "export trong barrel" (O1 bước 4) | Không có barrel | `domain/` được import theo đường dẫn (`AGENTS.md`: không có client barrel); `@/modules/community/domain/plan-draft` |

### 6.2 Server

| File | Nội dung | Task |
|---|---|---|
| `community/server/snapshot-trip.ts` | `createTripFromSnapshot(transaction, { userId, snapshot, startDate, name, description, destination, currency, coverKey, attribution \| null })`, tách nguyên văn từ `clonePublicPlan` | B1 |
| `community/server/clone-plan-service.ts` | Gọi hàm trên, giữ nguyên hành vi | B1 |
| `community/server/plan-draft-trip-service.ts` | `createTripFromDraft(userId, input)`: kiểm user ACTIVE, gọi `createTripFromSnapshot` không attribution, `coverKey` null (dùng marble theo điểm đến) | B1 |
| `community/server/ai-client.ts` | Interface `AiProvider`, `createOpenAiCompatibleProvider(config)`, `getAiProvider()` (đọc env; thiếu key → `AppError` 503 `AI_UNAVAILABLE`) | B2 |
| `community/server/plan-draft-prompt.ts` | System prompt + ví dụ (§5.3) | B2 |
| `community/server/plan-draft-service.ts` | `generatePlanDraft(userId, input, provider = getAiProvider())`: luồng §4 bước 2–6, gồm `safeParse` và lần gọi lại; chỉ biết `AiProvider` | B2 |
| `planning/server/place-search-service.ts` | Thêm `geocodeQuery(query, bias?)` không cần Trip (dùng lại `fetchPhoton`, `mapPhotonResponse`) và trả thêm `extent` khi có; `searchPlaces` giữ nguyên | B2 |
| `shared/env/schema.ts`, `server.ts` | `aiEnvironmentSchema`: `AI_API_KEY` tùy chọn; `AI_PROVIDER` tùy chọn (enum `gemini` \| `openai` \| `deepseek` \| `groq` \| `custom`, mặc định `gemini`); `AI_BASE_URL` tùy chọn (URL, mặc định theo `AI_PROVIDER`; URL từng nhà cung cấp cần xác minh ở O1; bắt buộc khi `custom`); `AI_MODEL` tùy chọn (mặc định theo `AI_PROVIDER`, chốt ở O1; bắt buộc khi `custom`); `getAiEnvironment()`; `isPlanDraftEnabled()` = có `AI_API_KEY` | B2 |
| `shared/http/rate-limit.ts` | Thêm `planDraftHour` (5/giờ/user), `planDraftDay` (15/ngày/user), `planDraftGlobalDay` (100/ngày toàn hệ thống) (D2) và `planDraftCreate` (20/giờ) | O1 (đã làm, contract dùng chung) |
| `shared/http/errors.ts` | Thêm `502` vào `HttpErrorStatus` cho `AI_DRAFT_FAILED` (trước đây kiểu này không có 502) | O1 (đã làm, contract dùng chung) |

Interface:

```ts
export interface AiJsonSchema {
  name: string;                        // "plan_draft"
  schema: Record<string, unknown>;     // từ z.toJSONSchema(aiPlanDraftSchema)
}

export interface AiProvider {
  /** Trả JSON đã parse (chưa kiểm zod). Ném AppError 502/503 theo bảng lỗi dưới. */
  generateJson(system: string, userJson: string, schema: AiJsonSchema): Promise<unknown>;
}
```

Bản cài đặt OpenAI-compatible (tên hàm theo tài liệu package `openai`, kiểm lại khi cài):

```ts
const options = PROVIDER_OPTIONS[env.AI_PROVIDER];   // bảng theo AI_PROVIDER, xem dưới
const client = new OpenAI({
  apiKey: env.AI_API_KEY,
  baseURL: env.AI_BASE_URL ?? options.defaultBaseUrl,
  maxRetries: 0,                       // sửa khi merge B2: 1 retry SDK × 2 lần gọi có thể vượt 300 s
});

const completion = await client.chat.completions.create(
  {
    model: env.AI_MODEL ?? options.defaultModel,
    messages: [
      { role: "system", content: system },
      { role: "user", content: userJson },
    ],
    response_format: options.jsonMode === "json_schema"
      ? { type: "json_schema", json_schema: { name: schema.name, schema: schema.schema, strict: true } }
      : { type: "json_object" },
    ...options.requestParams(8000),     // max_tokens hoặc max_completion_tokens, temperature, mức reasoning
  },
  { timeout: 90_000 },                 // timeout là tùy chọn request, không nằm trong body
);
```

- `PROVIDER_OPTIONS` (trong `ai-client.ts`) có một dòng cho mỗi giá trị của `AI_PROVIDER`: `defaultBaseUrl`, `defaultModel`, `jsonMode` (`json_schema` hay `json_object`) và `requestParams` (tên tham số giới hạn output, có gửi `temperature` không, tham số chọn mức reasoning thấp nhất). `custom` dùng `json_object`, `max_tokens`, `temperature`, không có mặc định cho URL và model. Giá trị từng dòng cần xác minh ở O1/E1; `jsonMode` do `AI_PROVIDER` quyết định, không có biến môi trường riêng.
- Khác biệt đã biết (cần xác minh ở O1/E1): model reasoning (ví dụ dòng GPT-5, `AI_PROVIDER=openai`) có thể dùng `max_completion_tokens` thay `max_tokens`, không nhận `temperature`, và tính token reasoning vào output; một số nhà cung cấp chỉ hỗ trợ `json_object`. `plan-draft-service.ts` không biết các khác biệt này.

`PROVIDER_OPTIONS` chốt ở O1 (tra trang chính thức ngày 2026-10-25; ô ghi "cần xác minh" là chưa có trên trang, B2 kiểm bằng test giả, E1 kiểm bằng gọi thật):

| `AI_PROVIDER` | `defaultBaseUrl` | `defaultModel` | `jsonMode` | Tham số |
|---|---|---|---|---|
| `gemini` (mặc định) | `https://generativelanguage.googleapis.com/v1beta/openai/` (trang OpenAI compatibility) | `gemini-3.5-flash-lite` | `json_schema` với `strict: true` — **đã gọi thật** (§10) | `max_tokens`, `temperature`, `reasoning_effort: "low"` — cả ba được nhận khi gọi thật (HTTP 200). Gemini 3 không tắt được thinking |
| `openai` | `https://api.openai.com/v1` (mặc định của SDK) | `gpt-5.4-nano` | `json_schema` (đã xác minh cho `gpt-5-nano`; cho `gpt-5.4-nano` cần xác minh) | `max_completion_tokens`, không gửi `temperature`, `reasoning_effort` mức thấp nhất (cần xác minh) |
| `deepseek` | `https://api.deepseek.com` | `deepseek-flash` | `json_object` (trang JSON mode; `response_format` chỉ nhận `text`/`json_object`) | `max_tokens`, `temperature` (không có tác dụng khi thinking bật), `reasoning_effort: "none"` (giá trị: `none`/`low`/`high`/`max`, mặc định `high`). Prompt phải có chữ "json" (luật §5.3 số 8 đã có); API "may occasionally return empty content" → coi như lỗi JSON, gọi lại |
| `groq` | `https://api.groq.com/openai/v1` | `openai/gpt-oss-20b` | `json_schema` với `strict: true` (model này hỗ trợ constrained decoding; strict yêu cầu mọi trường `required` và `additionalProperties: false`, schema đã đáp ứng) | `max_tokens` (cần xác minh), `temperature` (0 bị đổi thành 1e-8), `reasoning_effort: "low"` (cần xác minh) |
| `custom` | không có, bắt buộc `AI_BASE_URL` | không có, bắt buộc `AI_MODEL` | `json_object` | `max_tokens`, `temperature`, không gửi tham số reasoning |
- Hai lần gọi (lần đầu + 1 lần gọi lại) cộng thêm Photon phải nằm trong `maxDuration` của route.

Xử lý kết quả:

| Tình huống | Kết quả |
|---|---|
| `finish_reason === "length"` (bị cắt do `max_tokens`) | 502 `AI_DRAFT_FAILED` (không gọi lại: output sẽ lại dài như vậy) |
| Model từ chối (`message.refusal` có nội dung hoặc `finish_reason === "content_filter"`) | 502 `AI_DRAFT_FAILED` |
| JSON không parse được hoặc zod lỗi | gọi lại 1 lần; vẫn lỗi → 502 `AI_DRAFT_FAILED` |
| `OpenAI.RateLimitError`, `OpenAI.APIConnectionError` (gồm timeout), `APIError` có `status` ≥ 500 | 503 `AI_UNAVAILABLE` |
| Thiếu `AI_API_KEY` | 503 `AI_UNAVAILABLE` (và `isPlanDraftEnabled()` false nên UI không hiện lối vào) |
| Lỗi khác (ví dụ 400/401 do cấu hình sai) | để `errorResponse` log 500 như hiện có (B1 của M9) |

Log: chỉ ghi model, `usage` (token vào/ra), thời gian, số lần gọi, số item bị bỏ. Không bao giờ log `note` hay `destination` (giống quy tắc của place search).

### 6.3 Route (`src/app/api/v1/plan-drafts/`)

| Route | Body | Thành công | Lỗi |
|---|---|---|---|
| `POST /api/v1/plan-drafts` | `planDraftRequestSchema` | 200 `PlanDraftDto` | 400 validation, 401, 403 `ACCOUNT_DISABLED`, 403 `INVALID_ORIGIN`, 422 `DESTINATION_NOT_FOUND`, 429, 502 `AI_DRAFT_FAILED`, 503 `AI_UNAVAILABLE`, 503 `GEOCODING_UNAVAILABLE` |
| `POST /api/v1/plan-drafts/trips` | `createTripFromDraftSchema` | 201 trip (cùng hình dạng trả về khi tạo Trip) | 400, 401, 403, 429 |

`export const maxDuration = 300` cho route thứ nhất (giống các route Liveblocks ở M9-B6). Rate limit (D2: 5/giờ và 15/ngày mỗi user, 100/ngày toàn hệ thống) đếm **trước** khi gọi Photon/AI, đúng 1 lượt mỗi request kể cả khi có lần gọi lại. Lượt bị lỗi do AI vẫn tính vào giới hạn (chống spam "tạo lại").

### 6.4 UI

| File | Nội dung | Task |
|---|---|---|
| `src/app/trips/new/draft/page.tsx` | Server page: `requireCurrentUser`, `isPlanDraftEnabled()` sai thì `notFound()` | F1 |
| `community/ui/draft/plan-draft-form.tsx` | Form §5.1: ô điểm đến, stepper số ngày, chip sở thích (1–5), segmented nhịp độ/ngân sách/nhóm, ghi chú; dòng riêng tư ngay dưới ô ghi chú, đúng câu D9: "Your request is sent to a third-party AI provider (Google Gemini, free tier), which may use it to improve its models. Please don't enter personal information in the note." | F1 |
| `community/ui/draft/plan-draft-preview.tsx` | Danh sách ngày + bản đồ, "Removed N places we couldn't find on the map", cảnh báo ngày trống (`emptyDays`) và độ phủ, nhãn "AI draft — check opening hours before you go" | F1 |
| `community/ui/draft/create-trip-from-draft-dialog.tsx` | startDate, tên, currency (theo mẫu `clone-plan-dialog.tsx`) → chuyển tới `/trips/[id]/plan` | F1 |
| `community/ui/detail/plan-snapshot-view.tsx` | Tách phần thân (ngày + map) khỏi `PublicPlanDetail` để bản nháp dùng lại; `PublicPlanDetail` gọi lại component này, giao diện không đổi | F1 |
| `/trips/new` + trạng thái My Trips trống | Nút "Plan with AI" khi tính năng bật | F1 |

Trạng thái chờ: khung xương (skeleton) của danh sách ngày + chữ "Usually takes under a minute" (chỉnh theo số đo E1); nút hủy (AbortController). Lỗi 429 hiện thời gian chờ; 422 đánh dấu ô điểm đến; 502 có nút "Try again". Bản nháp giữ trong state của trang (thêm `sessionStorage` cho lần reload, bọc try/catch). Theo theme UI-02, kiểm cả 1440 và 390, sáng và tối.

## 7. Chi phí và độ trễ (ước lượng)

Giả định mỗi bản nháp 3 ngày: ~3.000 token vào (system + ví dụ + yêu cầu), ~4.000 token ra (JSON; với model reasoning, token reasoning cộng vào output). Lần gọi lại (nếu có) nhân đôi chi phí của bản nháp đó.

Theo D12, hiện chỉ dùng free tier nên chi phí thực tế là 0; bảng dưới chỉ để tham khảo cho phương án bật paid tier sau.

**Giá tra trên trang chính thức ngày 2026-10-25** (Standard/paid, USD / 1M token; chi phí mỗi bản nháp là phép tính của Orchestrator theo giả định trên, chưa đo `usage` thật):

| Model | Nguồn | Free tier | Giá vào / ra | ~USD mỗi bản nháp | 150 bản nháp/tháng |
|---|---|---|---|---|---|
| `gemini-3.5-flash-lite` (mặc định D1) | ai.google.dev/gemini-api/docs/pricing (cập nhật 2026-10-22) | Có, "Free of charge" | 0,30 / 2,50 (ra gồm token thinking) | ~0,011 | ~1,7 |
| `gemini-3.1-flash-lite` | như trên | Có | 0,25 / 1,50 | ~0,007 | ~1,0 |
| `gemini-2.5-flash-lite` (giới hạn cho người dùng cũ) | như trên | Có | 0,10 / 0,40 | ~0,002 | ~0,3 |
| `gemini-3.8-flash` (cao hơn một bậc) | như trên | Có | 0,75 / 3,75 tới 2026-12-31; 1,50 / 7,50 từ 2027-01-01 | ~0,017 (từ 2027: ~0,035) | ~2,6 (từ 2027: ~5,2) |
| `gpt-5.4-nano` | developers.openai.com/api/docs/pricing | Không thấy free tier | 0,20 / 1,25 (cached input 0,02) | ~0,006 (cộng token reasoning) | ~0,8 |
| `deepseek-flash` | api-docs.deepseek.com/quick_start/pricing | Không thấy free tier/credit | giờ cao điểm 0,30 / 1,20; ngoài giờ cao điểm bằng một nửa (cao điểm 01:00–04:00 và 06:00–10:00 UTC, thứ Hai–thứ Sáu) | ~0,003–0,006 | ~0,4–0,9 |
| `openai/gpt-oss-20b` (Groq) | console.groq.com/docs/models | Có free plan | 0,075 / 0,30 | ~0,0014 | ~0,2 |

Ghi chú: `gpt-5-nano` (0,05 / 0,40) đã "Deprecated" trên trang model; trang pricing của Gemini bị cắt khi đọc nên hàng 2.5 Flash-Lite được đọc lại riêng, kết quả khớp.

**Hạn mức free (tra 2026-10-25):**

- Gemini (trang Rate limits, cập nhật 2026-10-15): không có bảng số cho từng model. Trang ghi "Rate limits depend on a variety of factors (such as your usage tier) and can be viewed in Google AI Studio"; hạn mức tính **theo project, không theo API key**; RPD reset lúc nửa đêm giờ Thái Bình Dương. Số thật phải đọc ở AI Studio (`aistudio.google.com/rate-limit`) bằng tài khoản của user. **Project của user, `gemini-3.5-flash-lite` (ảnh AI Studio "Peak usage trends", 2026-10-25):** RPD **500** (đường Limit trùng vạch 500); RPM khoảng **15** và TPM khoảng **250K** (đường Limit nằm giữa vạch 10–20 và 200K–300K; đọc từ vị trí trên biểu đồ, không có nhãn số).
- Hệ quả: RPD 500 đủ cho D2 (tối đa 200 request/ngày). RPM 15 là trần chung theo phút của cả project: khi nhiều người tạo bản nháp cùng lúc (mỗi bản tối đa 2 request), request thứ 16 trong một phút bị 429 → 503 `AI_UNAVAILABLE`. Với 20–30 người dùng, khả năng này thấp; D2 hiện không có giới hạn theo phút. TPM 250K không phải nút thắt (~3.000 token vào mỗi request).
- Groq (trang Rate limits): bảng trả về là "base limits for the Developer plan" (ví dụ `openai/gpt-oss-20b` 30 RPM / 1K RPD / 8K TPM / 200K TPD), không phải Free plan; trang Models ghi TPM khác. Hạn mức tính theo organization. Số Free plan thật xem ở `console.groq.com/settings/limits`.
- OpenAI, DeepSeek: không có free tier cho model trên các trang đã đọc.

- Free tier (dev, E1 và production — D12): không tốn tiền. Giới hạn tổng của D2 (100/ngày; mỗi bản nháp có thể tốn 2 request khi gọi lại, tức tới 200 request/ngày) phải ≤ RPD free của project; nếu RPD < 200 thì hạ tổng/ngày xuống ⌊RPD / 2⌋. Vượt hạn mức → nhà cung cấp trả 429 → 503 `AI_UNAVAILABLE`.
- Điều khoản Gemini: "You may use only Paid Services when making API Clients available to users in the European Economic Area, Switzerland, or the United Kingdom." TripShare nhắm người dùng Việt Nam; nếu có người dùng ở EEA/Thụy Sĩ/Anh thì phải bật paid (D12).
- Tham khảo cho phương án paid tier sau: theo bảng trên, khoảng 0,0014–0,017 USD mỗi bản nháp, 150 bản nháp/tháng khoảng 0,2–2,6 USD (Gemini 3.8 Flash từ 2027 cao gấp đôi). Khi bật paid thì có thể nâng D2; Gemini Prepay cần nạp tối thiểu 5 USD (D12).
- Độ trễ: phần lớn nằm ở bước sinh output; E1 đo thật cho từng model. Photon thêm khoảng 5–15 s cho 10–25 request (tuần tự, cách nhau ≥ 500 ms; Data Cache 1 ngày). Vercel Hobby + Fluid compute cho tối đa 300 s (M9-B6).
- Photon public có chính sách sử dụng hợp lý (cần xác minh): mỗi bản nháp ~10–25 request; giới hạn D2 giữ tổng lượng ở mức thấp. `GEOCODING_BASE_URL` cho phép đổi sang Photon tự host nếu cần.

## 8. Rủi ro

| Rủi ro | Mức | Cách xử lý |
|---|---|---|
| AI bịa hoặc đưa địa điểm đã đóng cửa | Cao | §5.3 luật 3, §5.4 tra Photon + lọc theo vùng, nhãn "AI draft" trên UI; người dùng sửa được mọi thứ sau khi tạo Trip |
| Model rẻ biết ít địa điểm nhỏ nên Photon loại nhiều | Cao | Prompt ưu tiên điểm nổi tiếng; E1 đo tỷ lệ tra được; nâng lên model cao hơn một bậc (D1) nếu không đạt ngưỡng §5.5 |
| OSM ở Việt Nam thiếu quán nhỏ → bị bỏ nhiều | Trung bình | Thử lại bằng `name`; ngưỡng 50%; ngày trống chỉ cảnh báo |
| Model rẻ trả JSON sai hình dạng | Trung bình | `json_schema` khi có, mô tả schema trong prompt, zod `safeParse`, 1 lần gọi lại; E1 đo tỷ lệ |
| Nhà cung cấp không hỗ trợ `json_schema` | Trung bình | `json_object` + mô tả schema trong prompt + zod (§5.2) |
| Chi phí phát sinh | Thấp | Free tier (D12) không tốn tiền; nếu sau này bật paid thì D2 + cảnh báo ngân sách + log `usage` |
| Nhà cung cấp đổi hoặc cắt hạn mức free | Trung bình | O1 tra hạn mức và đặt D2 ≤ hạn mức; 429 → 503 `AI_UNAVAILABLE` với thông báo thân thiện trên UI; đổi nhà cung cấp chỉ bằng biến môi trường (`AI_PROVIDER=groq` free, `AI_PROVIDER=deepseek` rẻ); hoặc bật paid tier (D12) |
| Request chậm hoặc timeout | Trung bình | `maxDuration = 300`, timeout 90 s mỗi lần gọi, D3 tối đa 7 ngày, nút hủy |
| Refactor tạo Trip làm hỏng clone | Trung bình | B1 tách nguyên văn; integration test clone hiện có phải pass không sửa |
| Prompt injection qua `note` | Thấp | Chỉ ảnh hưởng bản nháp của chính người gửi; output đi qua zod; không có tool, không đọc dữ liệu người khác |
| Dữ liệu gửi bên thứ ba | Trung bình | Chấp nhận vì là demo đồ án (D12) và đã có thông báo D9 dặn không nhập thông tin cá nhân; không gửi dữ liệu Trip hay thông tin tài khoản |

## 9. Task DAG

```text
O1 (Orchestrator: chốt §2, tra giá + tên model, cài openai, kiểm nhà cung cấp mặc định, đóng băng plan-draft.ts, contracts)
 ├─► B1 backend: snapshot-trip refactor + create-trip-from-draft
 ├─► B2 backend: AiProvider, prompt, geocode, plan-draft service + route, env, rate limit
 └─► F1 frontend: trang draft, form, preview, dialog (mock theo DTO đã đóng băng)
B1, B2, F1 ─► E1 (đánh giá prompt trên ≥ 2 model, chạy tay) ─► V1 verifier ─► O2 docs + merge
```

Sở hữu file tách biệt: B1 = `snapshot-trip.ts`, `clone-plan-service.ts`, `plan-draft-trip-service.ts`, `src/app/api/v1/plan-drafts/trips/`; B2 = `ai-client.ts`, `plan-draft-prompt.ts`, `plan-draft-service.ts`, `planning/server/place-search-service.ts`, `src/shared/env/*`, `src/app/api/v1/plan-drafts/route.ts`; F1 = `community/ui/draft/*`, `community/ui/detail/plan-snapshot-view.tsx` + `public-plan-detail.tsx`, `src/app/trips/new/**`, trạng thái My Trips trống. `community/server.ts` (barrel) và `package.json`/lockfile chỉ Orchestrator sửa. Docs chung ghi nháp vào `docs/plans/ai-01-drafts/` rồi gộp ở O2 (như FEAT-01).

### O1 — Chuẩn bị (Orchestrator)

1. User chốt các điểm còn mở ở §2; ghi vào §2.
2. Tra trang chính thức của Gemini, OpenAI, DeepSeek, Groq: tên model hiện hành, giá, hạn mức free tier (request/phút, request/ngày), điều khoản dữ liệu free/paid; ghi vào §7 kèm ngày tra. So hạn mức free của nhà cung cấp mặc định với D2 (tính cả lần gọi lại) và hạ D2 nếu cần. Ghi cách bật paid cho Gemini (Cloud Billing, có cần tạo lại key không, cảnh báo ngân sách) để dùng sau (D12). Chốt URL endpoint OpenAI-compatible và model mặc định cho từng giá trị `AI_PROVIDER`.
3. Tạo nhánh từ `main` sau R1; cài `openai` (phiên bản chính xác). Kiểm bằng typecheck: client với `baseURL` tùy chỉnh, `response_format` kiểu `json_schema` với schema sinh từ `z.toJSONSchema`, và bảng `PROVIDER_OPTIONS` cho 5 giá trị `AI_PROVIDER`. Một lần gọi thật bằng key free tier tới `AI_PROVIDER=gemini` nếu user cho phép, để xác nhận `json_schema` được hỗ trợ và chốt `jsonMode` của dòng `gemini`.
4. Viết `community/domain/plan-draft.ts` (schema + DTO + hàm thuần có test; `domain/` import theo đường dẫn, không có barrel — xem §6.1); commit; SHA đó là baseline.
5. Viết Task Contracts `docs/agents/tasks/ai-01-contracts.md`.

### B1 — Tạo Trip từ snapshot (backend)

- Tách `createTripFromSnapshot`; clone gọi lại; thêm `createTripFromDraft` + route.
- Test: integration (PostgreSQL) — Trip, OWNER, Place, Itinerary + items, `YjsDocument` giải mã ra đúng plan; ngày có `items` rỗng tạo được; không có attribution; snapshot sai key/order → 400; user không ACTIVE → 403; toàn bộ test clone cũ pass không sửa.

### B2 — Sinh bản nháp (backend)

- Mọi file B2 ở §6.2/§6.3.
- Unit test cho `plan-draft-service.ts` với `AiProvider` mock (không mock package `openai`) và `fetch` Photon mock: luồng thành công; `DESTINATION_NOT_FOUND` không gọi AI; bỏ `NOT_FOUND`/`TOO_FAR`; bán kính theo `extent` (có/không có `extent`, sàn, trần); ngày bị lọc hết → `emptyDays`, không 502; dưới 50% → 502; JSON/zod lỗi lần đầu rồi đúng lần hai → 200 với đúng 2 lần gọi provider và 1 lượt rate limit; lỗi cả hai lần → 502; rate limit đếm trước khi gọi AI; log không chứa `note`/`destination`.
- Unit test cho `ai-client.ts` với client `openai` giả: `finish_reason === "length"` → 502; refusal / `content_filter` → 502; `RateLimitError`, `APIConnectionError`, status ≥ 500 → 503; thiếu key → 503 và `isPlanDraftEnabled()` false; với từng giá trị `AI_PROVIDER`: `response_format` đúng (`json_schema` hay `json_object`), tham số đúng (`max_tokens` hay `max_completion_tokens`, có/không `temperature`, mức reasoning), `baseURL` mặc định đúng và `AI_BASE_URL` ghi đè được; `custom` thiếu `AI_BASE_URL` hoặc `AI_MODEL` → lỗi cấu hình khi đọc env.
- Test prompt: chuỗi system cố định giữa hai lần build (snapshot test), có luật "chỉ JSON", ví dụ few-shot đọc đúng `aiPlanDraftSchema`.

### F1 — Giao diện (frontend)

- Mọi file F1 ở §6.4; client adapter gọi hai route.
- Component test: validation form (1–5 sở thích, 1–7 ngày, note ≤ 500); trạng thái chờ / hủy / lỗi 422, 429, 502, 503; preview hiện danh sách đã bỏ, ngày trống và cảnh báo độ phủ; dialog tạo Trip; `PublicPlanDetail` vẫn render như cũ.
- E2E (`src/test/e2e/plan-draft.spec.ts`): `page.route` trả fixture cho `POST /api/v1/plan-drafts`, sau đó tạo Trip thật qua route thứ hai, mở `/trips/[id]/plan` thấy đúng ngày và địa điểm. CI không gọi nhà cung cấp AI nào.
- Ảnh chụp 1440/390, sáng/tối cho form, chờ, preview, lỗi.

### E1 — Đánh giá prompt

Như §5.5: cùng bộ 13 yêu cầu (gồm ca 7 ngày) trên ít nhất 2 model của D1; ghi token từ `usage`. Chỉ dùng key free tier (D12), không tốn tiền; hết hạn mức thì chạy tiếp hôm sau hoặc giảm số ca, không tự bật paid tier. Kết quả dùng để chốt D1, bán kính và ngưỡng ở §5.4.

### V1 — Verifier

Gates đầy đủ (skill `gates`), integration, E2E; review theo contracts; kiểm không log nội dung người dùng; kiểm thiếu `AI_API_KEY` thì tính năng ẩn hoàn toàn; kiểm `plan-draft-service.ts` không import package `openai`; số module exception vẫn 1 mỗi file.

### O2 — Docs và đóng đợt

- `docs/01` (bỏ route optimization, thêm AI-01 vào phạm vi), plan 12 (bỏ M10), `docs/03` (2 route), `docs/04` (ai được gọi tính năng; nhà cung cấp AI bên thứ ba nào được gọi và dữ liệu nào được gửi), `docs/05` (service, `AiProvider`), `docs/09` (mock theo `AiProvider`, E1), `docs/10` (4 biến `AI_API_KEY`, `AI_PROVIDER`, `AI_BASE_URL`, `AI_MODEL`; hạn mức free tier và cách bật paid tier sau (D12); Vercel), `docs/13` (màn hình mới), `.env.example` (4 biến `AI_*`, để trống), `AGENTS.md` (milestone).
- Smoke trên production với key free tier: 2 bản nháp (một trong nước, một nước ngoài), tạo Trip từ một bản. Hết hạn mức thì chạy tiếp hôm sau, không tự bật paid tier.

## 10. Kết quả thực hiện

### O1 (2026-10-25, Orchestrator)

- Nhánh `ai/ai-01` trong worktree `D:/tripshare-worktrees/ai-01`, từ `main` @ `883b593`. Thư mục làm việc chính (`D:/tripshare`, nhánh `main`) không bị đổi nhánh vì đang có thay đổi chưa commit của phiên khác (`src/test/integration/date-change.integration.test.ts`).
- Dependency: `openai` **7.32.0** (`--save-exact`). Bản này phát hành 2026-10-09, cũ hơn 2 tuần (bản mới nhất là 7.43.0, ngày 2026-10-22; gói phát hành gần như mỗi ngày). Không có dependency runtime; peer tùy chọn `zod ^3.25 || ^4.0` và `undici` được lockfile nối vào bản đã có (`zod@4.6.5`, `undici@8.11.0`). Lockfile chỉ thêm `openai`.
- Tra giá và hạn mức: §7 (nguồn và ngày tra). D1 mặc định `gemini-3.5-flash-lite`; `PROVIDER_OPTIONS` ở §6.2.
- Domain: `src/modules/community/domain/plan-draft.ts` + `plan-draft.test.ts` (44 test). Khác biệt so với phác thảo: bảng ở §6.1. Commit `91444c5`.
- Contract dùng chung đóng băng trước khi chạy song song (commit thứ hai của O1, cùng commit với Task Contracts): 4 rule `RATE_LIMITS.planDraft*` (D2) và `502` trong `HttpErrorStatus` (+1 test). Nhờ vậy B1 và B2 không cùng sửa `rate-limit.ts`, và không task nào cần bản tạm.
- Gates trên worktree (Orchestrator chạy): `corepack pnpm typecheck` exit 0; `corepack pnpm lint` exit 0; `corepack pnpm format:check` exit 0; `corepack pnpm test:unit` 66 file, **458/458**; `node scripts/check-client-boundary.mjs` 42 entry, 0 server leak; `rg -c "import\(\"@/modules/planning" src/modules/collaboration src/modules/trips` = 1 và 1. Không chạy `build`/integration (O1 chỉ thêm file domain thuần và dependency chưa được import).
- **Lần gọi thật (2026-10-25, free tier, user cho phép):** smoke test tạm (config vitest nạp `AI_*` từ `D:/tripshare/.env.local`, `openai@7.32.0`, `maxRetries: 0`; đã xóa, không commit). Lần chạy đầu bỏ qua phần gọi vì file chưa có `AI_API_KEY`; sau khi user thêm key, gửi **đúng 1 request**:
  - Request: `gemini-3.5-flash-lite`, `response_format` `json_schema` (`strict: true`, schema từ `aiPlanDraftJsonSchema()`), `max_tokens: 8000`, `temperature: 0.4`, `reasoning_effort: "low"`; yêu cầu mẫu Đà Lạt 2 ngày, cafe + nature, balanced; system prompt ngắn (chưa phải prompt của B2).
  - Kết quả: HTTP 200, `finish_reason: "stop"`, không refusal, **5.481 ms**, `usage` 155 token vào / 889 token ra (1.044 tổng); JSON parse được và `parseAiPlanDraft` → `ok` (đúng 2 ngày, 4 + 3 điểm, `startTime` hợp lệ, `searchQuery` dạng Latin). Không có header rate limit trong response.
  - **Chốt `jsonMode` dòng `gemini` = `json_schema`.**
  - Quan sát cho E1 (chưa sửa gì): ngày 1 gộp Đồi chè Cầu Đất với Hồ Tuyền Lâm và Mê Linh Coffee Garden, các điểm này cách nhau khá xa, nên luật "các điểm trong một ngày gần nhau" cần prompt mạnh hơn. Vườn Quốc gia Bidoup Núi Bà cách trung tâm Đà Lạt vài chục km, có thể vượt sàn 30 km nếu Photon không trả `extent` đủ rộng cho Đà Lạt; E1 kiểm xem có bị `TOO_FAR` oan không.
### B1, B2, F1 — tích hợp vào `ai/ai-01` (2026-10-25, Orchestrator)

- B1 `5290a03` (merge `7e6569c`): `createTripFromSnapshot` dùng chung với clone, `POST /api/v1/plan-drafts/trips`. B1 chạy `test:integration` 11 file **126/126**; test clone/public-plan cũ không sửa.
- Orchestrator `afba65d`: `parseJsonBody` nhận `maxBytes` tùy chọn (mặc định 16 KiB không đổi); route tạo Trip từ bản nháp dùng 256 KiB (B1 đo bản nháp 7 ngày ~20–50 KB). +1 unit, +1 integration (bản nháp 7 ngày > 16 KiB → 201).
- B2 `317a955` (merge `3d94066`): `AiProvider`, prompt, `generatePlanDraft`, route, env `AI_*`, `geocodeQuery` + `extent`. Thứ tự `extent` của Photon **đã xác minh** bằng response thật (Lâm Đồng, relation): `[minLon, maxLat, maxLon, minLat]`; Đà Lạt (node) không có `extent` → sàn 30 km. Merge `3d94066` ghi nhầm barrel `community/server.ts` còn dấu conflict; sửa ở `ff17a93`.
- Orchestrator `ff17a93`: `AI_SDK_MAX_RETRIES` 1 → 0 (1 retry SDK × 2 lần gọi × 90 s có thể vượt `maxDuration` 300 s; retry 429 tốn RPM free).
- F1 phase 1 `0aaed1b` (merge `80c3bcf`), phase 2 `9507feb` (merge `e4c0254`), sửa giao diện `0dc5620` (fast-forward).
- Orchestrator `027d887`: `playwright.config.ts` bật tính năng cho E2E bằng provider giả (`AI_PROVIDER=custom`, cổng đóng). `39ff657`: cấu hình `AI_*` sai làm ẩn tính năng (log `env:ai`) thay vì làm hỏng `/trips/new` và My Trips trống. `a5ba56b`: spec E2E bấm "Day 2" (Plan UI-02 hiện từng ngày).
- Gates trên `ai/ai-01` (worktree có env): `typecheck`/`lint`/`format:check` exit 0; `test:unit` 78 file **571/571**; client boundary 47 entry, 0 leak; exception 1 và 1; `test:integration` 11 file **127/127**; `build` exit 0 (`ƒ /api/v1/plan-drafts`, `ƒ /api/v1/plan-drafts/trips`, `ƒ /trips/new/draft`).
- E2E: lần chạy đầy đủ 12 passed + `plan-draft.spec.ts` failed (lỗi test, dữ liệu đúng); sau `a5ba56b`: `plan-draft.spec.ts` **1 passed** (chạy lại 2 lần).
- Kiểm tra giao diện (Playwright, route bản nháp stub, không gọi AI): 24 ảnh form / chờ / xem trước / lỗi 502 / lỗi 422 / dialog tạo Trip ở 1440 và 390, sáng và tối (`.tripshare/playwright-mcp/ai01-*.png`, gitignored). Hai lỗi tìm thấy và đã sửa (`0dc5620`): "Mid-range" ngắt dòng ở 1440; khối "Your request" đứng trước `h1` ở 390. Đo lại: nhãn "Mid-range" cao 20 px = 1 dòng ở cả hai cỡ; ở 390 `h1` y=128, khối tóm tắt y=1593.
- Ghi chú, chưa sửa: (1) ở 390 chữ "Somewhere new" trong vé tóm tắt bị ngắt giữa từ; vé ở Create Trip (`trip-form.tsx`, có từ trước) dùng cùng cỡ chữ — để backlog sau AI-01. (2) Một lần chạy in stack component quanh `PlanDraftForm` trong log dev server; chạy lại 3 lần cùng luồng không tái hiện, console trình duyệt chỉ có lỗi 422 dự kiến.

### E1 lần 1 (2026-10-25) — dừng vì Photon không truy cập được

- Công cụ: `vitest.ai-eval.config.mts` + `src/test/provider/plan-draft-eval.provider.test.ts` (thay cho tên `scripts/eval-plan-draft.mjs` ở §5.5: service là TypeScript với alias `@/`, nên dùng khuôn provider test như Liveblocks). Chạy tay: `AI_EVAL_MODELS=gemini-3.5-flash-lite,gemini-3.1-flash-lite corepack pnpm exec vitest run --config vitest.ai-eval.config.mts`; key từ `.env.local`; kết quả chi tiết vào `.tripshare/ai-eval/` (gitignored). Unit gate không chạy nó (`src/test/provider/**` bị loại trừ).
- User đồng ý chạy. Kết quả: 26/26 ca `GEOCODING_UNAVAILABLE`. Ca 1–2 (`gemini-3.5-flash-lite`): tra điểm đến được, AI trả `finish_reason: "stop"` (1.480/1.424 và 1.482/664 token vào/ra), rồi tra từng điểm thì Photon hết thời gian chờ. Từ ca 3: tra điểm đến cũng hết 5 s, không gọi AI. Tổng chỉ **2 request Gemini**.
- Chẩn đoán: TCP tới `photon.komoot.io` (`116.202.51.114:443`) hết thời gian chờ từ máy user; từ mạng khác (công cụ web-fetch) bị `ECONNREFUSED` cùng IP → nhiều khả năng Photon public đang sập, không chỉ chặn IP của máy. Riêng `nominatim.openstreetmap.org` trên máy user phân giải thành `127.0.0.1` (chặn ở DNS/hosts, không liên quan AI-01).
- Hệ quả: Photon là điểm lỗi duy nhất của cả AI-01 lẫn place search có sẵn (FEAT-01); khi Photon sập, bản nháp trả 503 `GEOCODING_UNAVAILABLE` đúng thiết kế. Mỗi bản nháp gửi ~10–25 request tới Photon với 3 request song song, cao hơn nhiều so với place search (1 request mỗi lần gõ).

### Còn lại

- ~~Chạy lại E1 khi Photon hoạt động lại~~ (xong, E1 lần 3); V1; O2.
- User quyết (2026-10-26): giảm tải Photon — xong, xem mục dưới; chưa thêm nhà cung cấp geocoding dự phòng trong AI-01 (backlog sau release); chạy lại E1 khi Photon hoạt động lại.

### Giảm tải Photon (2026-10-26, Orchestrator, user đồng ý)

- `plan-draft-service.ts`: bỏ 3 worker song song; mọi request Photon của một bản nháp (điểm đến, từng điểm, lần thử lại bằng `name`) đi tuần tự qua `pacedGeocoder`, bắt đầu cách nhau ≥ `GEOCODE_PACING.intervalMs` (500 ms). Bản nháp 3 ngày (~10–15 request) chậm thêm ~5–8 s; 7 ngày packed (tối đa ~2 × 42 + 1 request) vẫn dưới `maxDuration`. Giãn cách tính theo từng bản nháp, không đồng bộ giữa các người dùng đồng thời.
- Test: thay "tối đa 3 cùng lúc" bằng "1 request mỗi lần, mỗi khoảng cách ≥ khoảng giãn cách" (9 request, `intervalMs` 25 ms trong test); các test khác đặt `intervalMs = 0`.

### E1 lần 2 (2026-10-26, sau khi giảm tải Photon)

Lệnh như lần 1; 26 ca (13 × 2 model), chạy 15:13–15:24 UTC. JSON: `.tripshare/ai-eval/gemini-3.5-flash-lite-2026-10-26T15-19-57-235Z.json`, `gemini-3.1-flash-lite-2026-10-26T15-24-17-786Z.json`.

| Chỉ số | `gemini-3.5-flash-lite` | `gemini-3.1-flash-lite` | Ngưỡng §5.5 |
|---|---|---|---|
| Bản nháp thành công | 9/13 | 7/13 | — |
| Đúng số ngày (ca AI trả lời) | 11/11 | 9/9 | 100% ✓ |
| JSON hợp lệ ngay lần đầu | 11/11 (không ca nào cần gọi lại) | 9/9 | 100% sau retry ✓ |
| Ca 7 ngày packed không bị cắt | `stop`, 3.016 token ra (Photon lỗi sau đó) | Gemini 503 | đạt (3.5) |
| Địa điểm tra được trên Photon (`NOT_FOUND`) | 0 / 103 bị `NOT_FOUND` | 2 / 77 | ≥ 80% ✓ |
| Bị `TOO_FAR` | 11 / 103 (7 Hà Giang, 3 Huế, 1 Đà Lạt) | 18 / 77 (9 Bangkok, 6 Hà Giang, …) | ≤ 5% ✗ |
| Sở thích được phủ (ca thành công) | 100% | 100% | ≥ 95% ✓ |
| Gemini 503 (`AI_UNAVAILABLE`) | 1 / 12 request | 5 / 13 request | — |
| Photon lỗi (`GEOCODING_UNAVAILABLE`) | 2 ca | 0 | — |
| Thời gian ca thành công | 28–60 s | 17–40 s | < 300 s ✓ |
| Token vào / ra mỗi ca | ~1.480 / 637–3.016 | ~1.480 / 906–2.109 | — |

Nguyên nhân `TOO_FAR` (đối chiếu bằng 3 request Photon thủ công, `limit=5`):

1. **Điểm đến sai:** "Bangkok" → kết quả đầu tiên là làng Bangkok ở Jawa Tengah, Indonesia (node, không `extent`); thủ đô Thái Lan (`R place=city`, có `extent`) đứng thứ 3 → cả 9 điểm `TOO_FAR`.
2. **Vùng không có `extent`:** Hà Giang (đã sáp nhập vào Tuyên Quang) trả về điểm/ranh giới lịch sử; khi không có `extent`, sàn 30 km quá nhỏ cho chuyến theo tỉnh (Đồng Văn, Mã Pí Lèng cách xa hơn nhiều).
3. **Chỉ lấy kết quả đầu tiên cho từng điểm:** "Đại Nội Huế" và 2 điểm trung tâm Huế bị `TOO_FAR` dù nằm ngay trung tâm; Photon trả kết quả khác vùng ở vị trí đầu cho truy vấn của AI, trong khi kết quả đúng có trong 5 kết quả.

Gemini 503 là lỗi quá tải phía Google, trả về nhanh (1,5–5,3 s); với `AI_SDK_MAX_RETRIES = 0` người dùng nhận 503 ngay.

Tên điểm đến hiển thị lấy từ Photon nên ra chữ địa phương: "東京都", "서울특별시".

### B2-R1 (2026-10-26, user đồng ý)

Contract `AI-01-B2-R1` (`3bb5812`), B2 commit `785aec7` (fast-forward vào `ai/ai-01`): `geocodeCandidates` (tối đa 5 ứng viên, có `extent` và `kind`) thay `geocodeQuery`; điểm đến ưu tiên vùng/thành phố có `extent`; vùng không `extent` → sàn `REGION_WITHOUT_EXTENT_FLOOR_KM = 150`; mỗi điểm lấy ứng viên đầu tiên trong bán kính (thử lại bằng `name` chỉ khi không có ứng viên nào trong bán kính); tên điểm đến = chữ người dùng gõ; lỗi 5xx nhanh của nhà cung cấp AI (≤ 10 s, `AI_SERVER_ERROR_RETRY`) được thử lại 1 lần sau 2 s, không thử lại 429/timeout/lỗi kết nối. Gates trên `ai/ai-01` sau merge: `typecheck`/`lint`/`format:check` exit 0; unit 78 file **583/583**; integration 11 file **127/127**; client boundary 0 leak; exception 1 và 1; `build` exit 0; E2E `plan-draft.spec.ts` 1 passed.

### E1 lần 3 (2026-10-26, sau B2-R1) — chốt

JSON: `.tripshare/ai-eval/gemini-3.5-flash-lite-2026-10-26T16-17-47-952Z.json`, `gemini-3.1-flash-lite-2026-10-26T16-19-41-067Z.json`.

| Chỉ số (`gemini-3.5-flash-lite`, 13 ca) | Kết quả | Ngưỡng §5.5 |
|---|---|---|
| Bản nháp thành công | 9/13 (4 ca `GEOCODING_UNAVAILABLE` do Photon) | — |
| Đúng số ngày / JSON hợp lệ ngay lần đầu | 12/12 ca AI trả lời | 100% ✓ |
| Ca 7 ngày packed | `stop`, 3.849 token ra, không bị cắt (Photon lỗi sau đó) | đạt ✓ |
| `NOT_FOUND` | 0 / 79 | ≥ 80% tra được ✓ |
| `TOO_FAR` | **3 / 79 = 3,8%** (Phú Quốc 1, Sa Pa 2) — Bangkok 9/9, Hà Giang 9/9, Huế 6/6 giữ hết | ≤ 5% ✓ |
| Sở thích được phủ | 100% | ≥ 95% ✓ |
| Gemini 503 | 0 | — |
| Thời gian ca thành công | 27–42 s | < 300 s ✓ |

`gemini-3.1-flash-lite`: không đo được — Photon trả lỗi ngay (0,3–5 s) cho cả 13 ca, lần chạy thứ hai liên tiếp sau ~100 request Photon trong vài phút. Dữ liệu chất lượng của model này lấy từ lần 2 (đúng ngày/JSON 100%, nhiều 503 hơn).

**Chốt E1:** D1 giữ `gemini-3.5-flash-lite`; tham số §5.4 giữ nguyên (sàn 30 km, đệm 20 km, trần 150 km; vùng không `extent` 150 km; ngưỡng 50%). Ghi chú còn mở: "Nhà thờ đá Sa Pa" bị `TOO_FAR` dù ở trung tâm (Photon không trả ứng viên trong vùng cho cả `searchQuery` lẫn `name`).

**Rủi ro còn lại — Photon public:** trong 3 lần E1 (~250 request Photon trong ~1 giờ), Photon từ chối/hết giờ ở 2 đợt, kể cả từ mạng khác. Ở quy mô 20–30 người dùng tải nhỏ hơn nhiều và Next Data Cache (1 ngày) gom truy vấn trùng, nhưng Photon vẫn là điểm lỗi duy nhất của AI-01 và place search (FEAT-01). Backlog sau release (user, 2026-10-26): nhà cung cấp geocoding dự phòng hoặc Photon tự host qua `GEOCODING_BASE_URL`.

### V1 lần 1 (2026-10-26, verifier) — FAIL tạm thời và khắc phục

Verifier chạy trên `197c961` (range `883b593..197c961`): typecheck/lint/format exit 0; unit 78 file 583/583; client boundary 0 leak; exception 1 và 1; `build` exit 0; integration 11 file 127/127; `git diff --check` sạch. `test:e2e`: 5 passed / 8 failed — dev server Turbopack báo `Cache corruption detected: checksum mismatch` trong `.next/dev` của worktree (652 lần `TurbopackInternalError`), 8 spec lỗi đều là spec AI-01 không chạm; `plan-draft.spec.ts` passed. Không có lỗi nghiêm trọng do code.

Phát hiện và xử lý (Orchestrator):

- **M1 (Major):** route đếm cả 3 rule trong một lần `enforceRateLimits`, nên request bị chặn bởi giới hạn user vẫn làm tăng bộ đếm toàn hệ thống; một user có thể khóa tính năng của mọi người đến hết ngày UTC. Sửa: đếm rule user trước, rule `planDraftGlobalDay` chỉ khi rule user qua (đúng ý D2); test khẳng định request bị chặn bởi giới hạn user không chạm bộ đếm toàn hệ thống.
- **m1:** không có hạn chót cho cả request: 56 điểm × 2 lần tra × Photon chậm có thể vượt `maxDuration`. Sửa: `DRAFT_DEADLINE.ms = 270_000` tính từ lúc bắt đầu bản nháp; không request Photon nào bắt đầu sau hạn → 503 `GEOCODING_UNAVAILABLE`; +1 test.
- **m2:** câu lỗi 502 chỉ nói "không đủ địa điểm trên bản đồ" trong khi 502 còn gồm JSON lỗi, bị cắt, bị từ chối. Sửa thành câu trung tính.
- **m3:** đổi tên test `ai-client` ghi "SDK retrying once" thành "no SDK retries".
- **m4:** ghi nhận: với lần thử lại 5xx nhanh, một bản nháp gọi nhà cung cấp tối đa 4 request HTTP (2 lần gọi × 2 lần thử); D2 100 bản nháp/ngày → tối đa 400 ≤ RPD 500 của project, vẫn trong hạn mức.
- **m5:** comment trong `playwright.config.ts` nói sai rằng request không stub "fail fast"; thực ra nó vẫn tra điểm đến trên Photon trước khi lỗi ở cổng AI đóng. Sửa comment (không đổi hành vi).
- **m6:** ghi nhận: `mapPhotonPlaceKind` xếp `place=country` vào `region` (ngoài danh sách B2-R1); vô hại vì bán kính tối đa 150 km.

- **D2 đã đối chiếu:** RPD 500 của project user (§7) ≥ 200 request/ngày tối đa của D2, giữ nguyên D2. Model mặc định giữ `gemini-3.5-flash-lite` (user, 2026-10-25); đổi model sau theo hiệu năng và giá là đổi `AI_MODEL`.

### O2 (docs) (2026-10-27, Orchestrator)

Gộp ba bản nháp `docs/plans/ai-01-drafts/{b1,b2,f1}-docs.md` (đã xóa thư mục, như FEAT-01) và cập nhật theo §10 (body 256 KiB cho route tạo Trip, Photon tuần tự + `DRAFT_DEADLINE`, `geocodeCandidates`, `AI_SDK_MAX_RETRIES = 0` + thử lại 5xx nhanh, tối đa 4 request HTTP mỗi bản nháp, rule toàn hệ thống đếm sau rule user, cấu hình `AI_*` sai làm ẩn tính năng, câu 502 trung tính, E1 bằng `vitest.ai-eval.config.mts`):

- `docs/03-api-routes.md`: `POST /api/v1/plan-drafts` và `POST /api/v1/plan-drafts/trips` (§11), 2 dòng route summary, ghi chú 502 ở place search.
- `docs/04-auth-permissions.md`: 3 dòng rate limit `plan-drafts` + thứ tự đếm (§22.1); mục "Bản nháp AI (AI-01)": quyền, dữ liệu gửi nhà cung cấp AI và Photon, câu D9 (§20).
- `docs/05-services.md`: catalog, bảng module `community`, §20.1 `snapshot-trip`/`planDraftTripService`, §20.2 `planDraftService` (provider, `PROVIDER_OPTIONS`, prompt, geocoding), transaction "Create Trip from plan draft", integration list, §27, service summary.
- `docs/09-testing-strategy.md`: thay "Future AI" bằng "Bản nháp AI (AI-01)" (unit, integration, E2E, E1 chạy tay ngoài mọi gate).
- `docs/10-deployment.md`: 4 biến `AI_*`, mục "Bản nháp AI (AI-01)" (free tier D12, hạn mức, paid tier sau, Vercel), Photon là điểm lỗi duy nhất + backlog, §20, §21.
- `docs/13-ui-ux-spec.md`: screen inventory, §29.1 Plan with AI, route `/trips/new/draft`, 2 dòng §63.
- `.env.example`: 4 biến `AI_*` để trống.
- `docs/01-overview-final.md` (D10): bỏ route optimization khỏi phạm vi, khác biệt, lộ trình và bảng ngoài phạm vi; thêm "Plan with AI (AI-01)"; sửa "Future AI / v1.x", dòng "Gợi ý bằng AI", kiến trúc, rủi ro.
- `docs/plans/12-implementation-plan.md`: M10 Route optimization đánh dấu DROPPED (giữ nội dung làm lịch sử), DAG có AI-01.
- `AGENTS.md`: một dòng AI-01 trong "Current milestone boundary".

### V1 lần 2 (2026-10-27, verifier) — PASS

- Orchestrator: xóa cache Turbopack hỏng `.next/dev` (gitignored), chạy lại `corepack pnpm test:e2e` trên `262e2c9`: **13 passed (7.3m)**, 0 `TurbopackInternalError`.
- Verifier review `197c961..262e2c9`: M1, m1, m2, m3, m5 sửa đúng; m4, m6 đã ghi nhận; không có lỗi mới. Chạy lại: `typecheck`/`lint`/`format:check` exit 0; `test:unit` 78 file **584/584**; client boundary 47 entry, 0 leak; exception 1 và 1; `git diff --check` sạch. Kết luận **PASS**; rủi ro còn lại: Photon public là điểm lỗi duy nhất (backlog).

### Còn mở sau AI-01

- Merge `ai/ai-01` vào `main` sau M9 R1; thêm `AI_API_KEY` (free tier, nên dùng project AI Studio riêng cho production) vào Vercel Production ngay trước merge; smoke production: 2 bản nháp (một trong nước, một nước ngoài) và tạo Trip từ một bản.
- Backlog: nhà cung cấp geocoding dự phòng hoặc Photon tự host; "Somewhere new" ngắt giữa từ ở 390 px (vé tóm tắt, cũng có ở Create Trip); "Nhà thờ đá Sa Pa" bị `TOO_FAR`.
- Docs route optimization (user đồng ý 2026-10-27): thêm ghi chú "Đã bỏ (2026-10-25)" / "Dropped" dưới tiêu đề các mục route optimization trong `docs/02`, `03` §8, `04` §19, `05` §18, `07` §16, `08` (đầu file), `09` §13, `13` §18, `TRIPSHARE-CODEX-HANDOFF.md` §18 và gạch các dòng tóm tắt/kế hoạch M10 (`docs/03`, `05`, `13`, handoff, `docs/ui/component-map.md`); nội dung cũ giữ làm lịch sử. Worktree `ai-01-b1`, `ai-01-b2`, `ai-01-f1` đã xóa (nhánh `agent/ai-01/*` vẫn giữ, đều đã nằm trong `ai/ai-01`).
