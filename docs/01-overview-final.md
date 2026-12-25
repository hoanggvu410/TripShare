# TripShare — Product Overview

## 1. Tóm tắt sản phẩm

TripShare là một web app kết hợp lập kế hoạch chuyến đi cộng tác, quản lý chi phí nhóm và thư viện kế hoạch du lịch cộng đồng. Một nhóm có thể cùng xây dựng Plan riêng tư theo thời gian thực, tính toán chia tiền, sau đó OWNER xuất bản một snapshot an toàn để người khác khám phá và clone thành Trip riêng.

TripShare tập trung vào **Community Travel Plans**: kế hoạch hoàn chỉnh có thể tái sử dụng, không phải công cụ đánh giá địa điểm hay mạng xã hội kiểu Facebook. Không có follow, feed hoặc chat. Từ Đợt B (`docs/plans/31-wave-b-community-engagement-plan.md`) plan công khai có like, lượt xem và bình luận công khai (không reply, không sửa, không báo cáo).

## 2. Vấn đề đang giải quyết

| Vấn đề | Hiện trạng | Hệ quả |
|---|---|---|
| Lên lịch trình nhóm | Google Docs/Sheets hoặc group chat, không đồng bộ thời gian thực | Sửa chồng chéo, mất bản cập nhật của người khác, không ai chắc bản nào là mới nhất |
| Ghi chú địa điểm/quán ăn | Rải rác trong tin nhắn, dễ trôi mất | Đến nơi quên mất ai đã recommend gì |
| Chia tiền sau chuyến đi | Tính tay hoặc ghi note rời rạc | Sai sót, phát sinh nhiều giao dịch hoàn trả vòng vo không cần thiết giữa các thành viên (A trả B, B trả C, trong khi C có thể trả thẳng A) |
| Dùng khi di chuyển | Phải chuyển qua lại giữa group chat, tài liệu, bản đồ và công cụ chia tiền | Mất ngữ cảnh và thao tác bất tiện trên thiết bị di động |

## 3. Đối tượng người dùng

**Người dùng chính:** nhóm bạn/đồng nghiệp (khoảng 3-8 người) cùng lên kế hoạch một chuyến đi chung, quen dùng smartphone/web; và người muốn khám phá, tái sử dụng kế hoạch công khai do cộng đồng chia sẻ.

**Không nhắm tới (ở giai đoạn này):**
- Đại lý du lịch, doanh nghiệp tổ chức tour (nhu cầu vận hành khác hẳn: booking, hợp đồng, thanh toán B2B)
- Người chỉ cần đánh giá từng địa điểm riêng lẻ; Explore của TripShare tập trung vào kế hoạch chuyến đi hoàn chỉnh

## 4. Mục tiêu sản phẩm

1. Cho phép nhiều thành viên **cùng chỉnh sửa lịch trình đồng thời** mà không mất dữ liệu của nhau hay cần "khóa" từng người một lượt.
2. **Giảm thiểu số giao dịch hoàn trả** cần thiết sau chuyến đi thông qua thuật toán tối giản hóa nợ nhóm, thay vì mỗi người tự cộng trừ thủ công.
3. Gom bản đồ, ghi chú địa điểm, và feedback quán ăn vào **một nơi duy nhất gắn liền với lịch trình**, thay vì tách rời khỏi ngữ cảnh chuyến đi.
4. Đưa sản phẩm ra sử dụng thật với **20-30 người dùng hoạt động** trong đợt ra mắt đầu tiên (dùng cho các chuyến đi thật của chính họ), thu thập phản hồi để định hướng các vòng cải tiến tiếp theo.
5. Cho phép OWNER **publish Plan thành snapshot công khai**, để cộng đồng explore và clone thành Trip riêng mà không lộ dữ liệu riêng tư.

## 5. Phạm vi (Scope)

### v1 Core

**Quản lý chuyến đi & thành viên**
- Tạo trip, mời thành viên bằng link mời (generic signed invitation token có thời hạn); v1 không gửi lời mời qua email
- Chỉ owner được mời/xóa thành viên và xóa toàn bộ trip; member có thể tự rời trip
- Owner không thể rời trip ở v1 vì chưa hỗ trợ transfer ownership
- Ảnh bìa (M9-F5): OWNER chọn một ảnh bìa từ bộ ảnh tuyển sẵn (catalog tĩnh, 12 ảnh: biển, thiên nhiên, địa danh, văn hóa) hoặc "No cover"; ảnh hiện ở My Trips, thẻ Explore và banner trang public plan. Không có upload. Chưa chọn, key không còn trong catalog hoặc ảnh lỗi thì dùng marble theo điểm đến. Publish/republish copy ảnh bìa sang PublicPlan; clone giữ ảnh bìa của plan gốc

**Plan**
- Plan và Expense Tracking là **hai tab/chức năng tách biệt**
- Lịch trình theo từng ngày, kéo-thả sắp xếp thứ tự địa điểm trong ngày
- Đồng bộ chỉnh sửa thời gian thực giữa nhiều thành viên (CRDT) — nhiều người sửa cùng lúc không mất dữ liệu của nhau
- Owner điều khiển `planMode = VIEW | EDIT`, mặc định `EDIT`
  - `VIEW`: member chỉ được xem Plan và thêm/xóa comment của chính mình; owner vẫn có quyền chỉnh sửa Plan
  - `EDIT`: member được thêm/sửa/xóa dữ liệu Plan dùng chung như itinerary và place
- `planMode` **chỉ áp dụng cho Plan**, không ảnh hưởng Expense Tracking

**Bản đồ & địa điểm**
- Hiển thị địa điểm trên bản đồ (OpenStreetMap/Leaflet)
- Tìm địa điểm theo tên khi thêm Place: server proxy tới Photon (dữ liệu OpenStreetMap), tối đa 5 gợi ý, chọn một gợi ý thì form tự điền tên, địa chỉ, tọa độ, category; trình duyệt không gọi Photon trực tiếp. Khi tìm kiếm không khả dụng, click bản đồ hoặc nhập tọa độ tay vẫn dùng được
- Ghi chú/feedback theo từng địa điểm, gắn liền với ngữ cảnh chuyến đi

**Expense Tracking**
- Là tab/chức năng độc lập với Plan; không bị ảnh hưởng bởi `planMode`
- Ghi nhận chi tiêu với 3 chế độ chia: đều nhau, theo tỷ lệ, tùy chỉnh theo từng người
- Mọi thành viên trong trip đều có thể tạo expense; chỉ người tạo expense mới được sửa/xóa expense đó
- Người tạo expense có thể khác người thực tế thanh toán (`paidBy`)
- **Tối giản hóa giao dịch hoàn trả** (debt simplification) — dùng heuristic dựa trên net balance để giảm đáng kể số giao dịch cần thực hiện để mọi người hòa vốn, thay vì hoàn trả từng cặp một cách thủ công
- **Settle-up checklist**: mọi thành viên xem danh sách giao dịch gợi ý; chỉ người trả hoặc người nhận của một giao dịch được đánh dấu "đã trả" (đúng toàn bộ số tiền) và bỏ đánh dấu. Khoản đã trả được cộng vào balance; khi expense không đổi, đánh dấu một dòng chỉ làm dòng đó biến mất khỏi danh sách. Settlement hiện thêm một dòng "N khoản nợ trực tiếp → M giao dịch". Không hỗ trợ trả một phần hoặc số tiền tự nhập.

**Nền tảng kỹ thuật**
- Xác thực người dùng, kiểm soát truy cập theo vai trò
- Password dùng Argon2id; email verification/reset được gửi qua Resend
- User account có 3 trạng thái: `ACTIVE` (đăng nhập bình thường), `DELETED` (không đăng nhập; email được thay bằng tombstone để email gốc có thể đăng ký account mới), `BANNED` (không đăng nhập; giữ nguyên email để không thể tạo lại account bằng email đó). Mặc định là `ACTIVE`.
- v1 không có admin dashboard/API; admin thao tác trực tiếp trong database khi cần. Ban account chỉ đổi `User.status`; xóa account phải đổi `User.status` và tombstone email trong cùng transaction.
- Kiểm thử tự động (unit + end-to-end) và CI/CD
- Triển khai production, theo dõi lỗi runtime

### v1 Community

**Publish Plan**
- Chỉ OWNER được publish Plan của Trip
- Publish tạo `PublicPlan` snapshot tách khỏi Trip/Yjs đang hoạt động
- Không publish Expense, ExpenseSplit, TripMember, private comment hoặc private auth/realtime state
- Các thay đổi Yjs sau khi publish không tự động sửa snapshot đã công khai

**Explore Public Plans**
- Public reader có thể xem danh sách và chi tiết `PublicPlan` mà không cần là Trip member
- Public access không cấp quyền vào Trip, Yjs room hoặc dữ liệu riêng tư nguồn

**Clone Public Plan**
- User `ACTIVE` đã đăng nhập có thể clone `PublicPlan` thành Trip riêng mới
- Trip clone có OWNER TripMember, Places, Plan và YjsDocument độc lập với nguồn
- Không clone Expense, ExpenseSplit, thành viên hoặc private comment

### Plan with AI (AI-01)

Thay cho route optimization (v1 Stretch cũ, bỏ theo quyết định của user 2026-10-25, plan 29 D10). Plan: `docs/plans/29-ai-01-plan-draft-plan.md`.

- User `ACTIVE` nhập điểm đến, số ngày (1–7), sở thích, nhịp độ, ngân sách, nhóm đi và ghi chú tùy chọn; server gọi một nhà cung cấp AI (giao diện OpenAI-compatible, mặc định Google Gemini `gemini-3.5-flash-lite`) để lập **bản nháp lịch trình theo từng ngày**
- Mọi địa điểm được kiểm trên bản đồ: LocationIQ (Wave E), Photon làm dự phòng, cả hai dữ liệu OpenStreetMap; từ Wave F mỗi điểm được hỏi theo tên tiếng Anh rồi tên gốc trước khi nhờ Photon. Điểm không tìm thấy hoặc nằm ngoài vùng điểm đến không vào lịch trình và được liệt kê sau lịch trình ("Suggested, but not on the map") để người dùng tự thêm; bản nháp được trả về khi còn ít nhất một điểm (Wave F bỏ ngưỡng 50%)
- Người dùng xem lại bản nháp (danh sách ngày + bản đồ), tạo lại hoặc sửa yêu cầu, rồi tạo một **Trip riêng tư mới** từ bản nháp và sửa tiếp như mọi Trip khác. Bản nháp không được lưu ở server
- Chỉ dùng free tier của nhà cung cấp AI (plan 29 D12); form ghi rõ yêu cầu được gửi tới bên thứ ba và dặn không nhập thông tin cá nhân. Không gửi dữ liệu Trip riêng tư hay thông tin tài khoản nào
- Giới hạn 5 bản nháp/giờ, 15/ngày mỗi user và 100/ngày toàn hệ thống; không có API key thì tính năng ẩn hoàn toàn
- Không xét giờ mở cửa, giá vé, thời tiết; không tối ưu thứ tự theo quãng đường

### Future AI / v1.x

- Semantic search trên dữ liệu `PublicPlan` công khai
- Chatbot hỏi đáp và gợi ý Plan/Place dựa trên dữ liệu cộng đồng (RAG), kèm citation tới nguồn công khai
- Không cho AI truy cập tùy ý vào Trip riêng tư
- Ngoài một model provider cho AI-01 và trợ lý Wave C (hỏi đáp du lịch, hướng dẫn TripShare), chưa triển khai embedding, vector store hay RAG; trợ lý không có công cụ và không sửa Trip

### Ngoài phạm vi v1

| Tính năng | Lý do tạm gác |
|---|---|
| Archive, Notifications, global Search, Weather, Packing List, Budget và Trip Readiness | Là roadmap sau v1; cần contract/schema/provider riêng và không chặn luồng Core + Community |
| Mạng xã hội đầy đủ: follow, DM/chat, notification feed, social graph, báo cáo/kiểm duyệt bình luận, reply lồng nhau | Community tập trung Publish, Explore, Clone, và (Đợt B) like, lượt xem, bình luận công khai trên plan |
| Upload avatar, gallery lớn, ảnh gắn với địa điểm, báo cáo/kiểm duyệt ảnh | Đợt D (plan 33) chỉ thêm ảnh của Trip: OWNER tải tối đa 10 ảnh, ảnh đầu là ảnh bìa, hiện dạng chồng polaroid bấm để lật; mọi ảnh công khai khi publish. Avatar giữ ảnh Google hoặc avatar mặc định. Phần còn lại (toggle công khai từng ảnh, thành viên cùng tải, nút báo cáo) để sau |
| Tích hợp đặt vé/booking | Phụ thuộc đối tác bên thứ ba, không phải vấn đề cốt lõi đang giải quyết |
| AI tự sửa Trip đã có (tool calling), lưu lịch sử chat, RAG/embedding | Đợt C chỉ thêm trợ lý hỏi đáp ("Ask TripShare" ở Explore và My Trips, plan 32): đọc một Trip người dùng chọn, gợi ý địa điểm, người dùng bấm "Add to {Trip}"; AI không tự ghi gì. Lịch sử chat được lưu riêng cho từng người từ plan 41 L24. Tool calling và RAG: không làm (L-D23) |
| Ứng dụng di động native | Web responsive đã đáp ứng use case chính (dùng trên điện thoại qua trình duyệt); native app cần chi phí duy trì riêng biệt |
| Offline-first (dùng được khi mất mạng) | Đã cân nhắc, nhưng cần cơ chế đồng bộ và giải quyết xung đột offline riêng cho Plan và Expense, vượt ngân sách hiện tại; web responsive khi có mạng đáp ứng use case chính |
| Đa tiền tệ | Giả định ban đầu: nhóm dùng chung một loại tiền tệ; mở rộng khi có nhu cầu thực tế từ người dùng đi nước ngoài |

## 6. Tiêu chí thành công

| Tiêu chí | Mục tiêu |
|---|---|
| Người dùng thật | 20-30 người dùng hoạt động, dùng cho chuyến đi thật (không phải dữ liệu giả lập) |
| Hiệu quả thuật toán chia tiền | Giảm rõ rệt số giao dịch cần thực hiện so với cách hoàn trả từng cặp thủ công (đo bằng số liệu trước/sau trên dữ liệu thật) |
| Độ trễ đồng bộ realtime | Thay đổi lịch trình hiển thị cho các thành viên khác trong khoảng thời gian gần như tức thời, ở mức chấp nhận được cho việc lập kế hoạch cộng tác |
| Độ ổn định | Không mất dữ liệu người dùng trong suốt giai đoạn thử nghiệm; luồng chính (tạo trip → lập lịch → ghi chi tiêu → xem kết quả chia tiền) có kiểm thử tự động bao phủ |
| An toàn Community | PublicPlan không lộ expense/member/private comment; clone độc lập với Trip nguồn và snapshot công khai |
| Vận hành | CI/CD chạy ổn định, có giám sát lỗi runtime trên môi trường production |

## 7. Kiến trúc kỹ thuật (tổng quan)

| Lớp | Công nghệ | Ghi chú |
|---|---|---|
| Frontend | Next.js (App Router) + React + TypeScript, Tailwind CSS | |
| Backend | Next.js Route Handlers (kiến trúc monolith) | Không tách microservices — quy mô hiện tại không cần độ phức tạp vận hành đó |
| Database | PostgreSQL (Neon) | Quan hệ dữ liệu (trip–member–expense–itinerary) hợp mô hình quan hệ |
| ORM | Prisma | |
| Xác thực | NextAuth.js | |
| Bản đồ | Leaflet + OpenStreetMap | |
| Đồng bộ thời gian thực | Yjs (CRDT) qua Liveblocks | 1 Yjs document cho mỗi trip |
| Bản nháp AI (AI-01) | Package `openai` tới endpoint OpenAI-compatible (mặc định Google Gemini free tier, `gemini-3.5-flash-lite`, dự phòng `gemini-3.1-flash-lite` cùng key; Wave E) + LocationIQ (free plan), Photon dự phòng | Tùy chọn; không có `AI_API_KEY` thì tắt; không có `LOCATIONIQ_API_KEY` thì chỉ Photon |
| Kiểm thử | Vitest (unit), Playwright (E2E) | |
| CI/CD | GitHub Actions | |
| Triển khai | Vercel | |
| Giám sát lỗi | Sentry | |

Chi tiết đầy đủ: xem `docs/02-erd-final.md` (mô hình dữ liệu), `docs/03-api-routes.md` (API), `docs/05-services.md` (service layer), `docs/07-realtime-sync.md` (kiến trúc realtime), `docs/10-deployment.md` (triển khai).

## 8. Ràng buộc

- **Đội ngũ nhỏ** ở giai đoạn hiện tại — phạm vi được giữ tinh gọn có chủ đích để đảm bảo mọi tính năng trong v1 đều hoàn thiện và đáng tin cậy, thay vì dàn trải nhiều tính năng dở dang.
- **Hạ tầng chi phí thấp** cho giai đoạn ra mắt ban đầu (free/low-cost tier của Vercel, Neon, Liveblocks) — kiến trúc cần đủ đơn giản để vận hành với chi phí gần bằng không ở quy mô người dùng ban đầu, và có đường nâng cấp rõ ràng khi cần scale.
- **Không có ứng dụng di động native ở v1** — ưu tiên một trải nghiệm web responsive hoàn thiện trước khi đầu tư thêm nền tảng.

## 9. Điểm khác biệt

Phần lớn công cụ lập lịch trình hiện có tách rời cộng tác nhóm, chia tiền và khả năng tái sử dụng một kế hoạch hoàn chỉnh. Các app chia tiền mạnh về tính toán nhưng không gắn với lịch trình; các nguồn khám phá thường cung cấp địa điểm rời rạc thay vì một Plan có thể clone.

TripShare tập trung vào khoảng trống đó với ba năng lực chính:
1. **Đồng bộ cộng tác thời gian thực** (CRDT) cho lịch trình — nhiều người sửa cùng lúc không xung đột.
2. **Tối giản hóa giao dịch chia tiền** — thuật toán heuristic dựa trên cân bằng ròng (net balance), giảm số giao dịch hoàn trả cần thiết so với cách tính thủ công.
3. **PublicPlan snapshot độc lập** — OWNER có thể publish Plan an toàn; người khác explore và clone mà không truy cập Trip riêng tư.

**Plan with AI** (AI-01) là tiện ích bổ sung để bắt đầu nhanh một Trip từ bản nháp lịch trình đã kiểm trên bản đồ, không phải điều kiện hoàn thành v1 Core + Community.

## 10. Lộ trình tổng quan

Ở mức tổng quan, sản phẩm được xây theo trình tự:

1. **Nền tảng dữ liệu & CRUD cơ bản** — trip, thành viên, xác thực, phân quyền
2. **Lịch trình & bản đồ** — itinerary kéo-thả, tích hợp bản đồ và ghi chú địa điểm
3. **Chia tiền & thuật toán tối giản hóa** — ghi nhận chi tiêu, tính toán và hiển thị kết quả chia tiền tối ưu
4. **Đồng bộ thời gian thực** — chuyển lịch trình sang mô hình CRDT, kiểm thử đa người dùng đồng thời
5. **Community** — publish snapshot, explore public plans, clone thành Trip độc lập
6. **Hoàn thiện v1** — kiểm thử tự động, CI/CD, hardening và chuẩn bị ra mắt
7. **Ra mắt & thu thập người dùng thật** — mời nhóm sử dụng cho chuyến đi thật, thu thập phản hồi
8. **Plan with AI (AI-01)** — bản nháp lịch trình bằng AI cho Trip mới, merge sau khi M9 phát hành
9. **Future AI** — semantic search, chatbot hỏi đáp/RAG trên dữ liệu công khai sau v1

## 11. Rủi ro đã biết

| Rủi ro | Mức độ | Hướng xử lý |
|---|---|---|
| Cold-start — chưa có người dùng để tạo giá trị mạng lưới | Trung bình | Không phụ thuộc network effect (không phải mạng xã hội); giá trị đến ngay từ nhóm nhỏ đầu tiên dùng cho chuyến đi thật của chính họ |
| Chi phí dịch vụ bản đồ/realtime tăng khi có nhiều người dùng hơn | Thấp ở quy mô hiện tại | Dùng OpenStreetMap (miễn phí) thay vì Google Maps; theo dõi usage của tier miễn phí Liveblocks/Neon, có phương án tự host khi cần |
| Thuật toán tối giản hóa nợ là heuristic, không đảm bảo số giao dịch tối ưu tuyệt đối | Thấp | Chấp nhận có chủ đích — heuristic dựa trên net balance ưu tiên giảm mạnh số giao dịch trong thời gian hợp lý; ghi rõ giới hạn trong tài liệu thuật toán |
| Bản nháp AI phụ thuộc geocoder public (LocationIQ free, Photon dự phòng; Wave E) và hạn mức free tier của Gemini (có model dự phòng) | Trung bình | Hết hạn mức AI thì bản nháp báo lỗi thân thiện (503). Từ Wave F Photon lỗi không còn làm hỏng bản nháp (cầu dao bỏ qua Photon, LocationIQ trả lời) và gợi ý điểm đến chuyển sang LocationIQ; Photon lỗi vẫn làm mất tìm kiếm Place (click bản đồ, nhập tọa độ tay vẫn dùng được); backlog: Photon tự host qua `GEOCODING_BASE_URL` |
| Đồng bộ CRDT có độ phức tạp kỹ thuật cao hơn CRUD thông thường | Trung bình | Xây dựng demo độc lập và kiểm thử kỹ trước khi tích hợp vào sản phẩm thật (xem `docs/07-realtime-sync.md`) |
