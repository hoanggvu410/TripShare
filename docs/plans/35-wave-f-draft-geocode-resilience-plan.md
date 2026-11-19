# Đợt F — Tra địa điểm của bản nháp bền hơn (tên gốc, cầu dao Photon, giữ bản nháp thiếu)

## TL;DR (đọc phần này trước; chi tiết ở các mục dưới)

- Sự cố (log Vercel 2026-11-12, user gửi): `POST /api/v1/plan-drafts` 502 sau **69,2 s**. AI 13,4 s, 1 lần gọi, 14 điểm. Tra địa điểm 55,4 s: giữ 5, `NOT_FOUND` 6, `TOO_FAR` 3. Ba `GET /api/v1/destinations/suggest` trả 503 một phút trước đó.
- Nguyên nhân: (1) mỗi điểm chỉ tra **một lần** bằng `searchQuery` (tên Latin/tiếng Anh do AI viết, A-D10); LocationIQ khớp tên chặt nên trượt 9/14; (2) Photon, lưới đỡ duy nhất, không trả lời: 8 lần chờ đủ 5 s; (3) lỗi Photon ở nhánh dự phòng bị nuốt (`place-search-service.ts`, `.catch(() => [])`) nên không ngắt sớm và bị báo thành 502 lỗi AI; (4) ngưỡng 50% bỏ cả bản nháp.
- Sẽ làm: tra lần hai bằng **tên gốc** trên LocationIQ trước khi nhờ Photon; Photon dự phòng timeout 3 s và cầu dao; báo đúng 503; gợi ý điểm đến dự phòng sang LocationIQ; **bỏ ngưỡng 50%** (còn ≥ 1 điểm thì trả bản nháp); điểm không tìm thấy hiện ở cuối lịch trình.
- Quyết định user 2026-11-14: F-D1, F-D2, F-D3, F-D4, F-D5, F-D6 (xem §2). Hợp đồng không đổi: route, DTO, mã lỗi. Không migration, không dependency mới.
- Thứ tự: O1 → B1 → B2 → F1 → V1 → O2 trên nhánh `wave-f/wf`. **O1, B1, B2, F1, V1 xong (2026-11-14)**; gộp `main` và push theo lệnh của user cùng ngày. E1 chạy lại 13/13 OK, trung vị 10,4 s; docs `docs/0x` cập nhật 2026-11-15 (O2).
- Đo thật (20 cặp `searchQuery`/tên gốc, LocationIQ thật): chỉ `searchQuery` 15/20; qua đường mới 20/20 (4 nhờ tên gốc, 1 nhờ Photon). Gates quick + build sạch, unit 1005/1005, integration 255/255 (21 file), E2E `plan-draft` 1 passed, V1 PASS (không Blocker/Major). Chưa xem giao diện trên trình duyệt.
- Trạng thái: **FROZEN 2026-11-14** theo các duyệt của user ở trên; các chi tiết [Khuyến nghị] do Orchestrator chọn, đổi được trước khi gộp.

- Task family: WF. Owner: Orchestrator. Người thực hiện: Orchestrator làm trực tiếp, tuần tự, một nhánh trong `D:/tripshare` (plan nhỏ, không cần chép env sang worktree); V1 bằng subagent `verifier`.
- Nhãn: **[Đã xác minh trong repo]** (`main` @ `cb56fef`), **[Đã xác minh trong docs chính thức]** (đọc 2026-11-14), **[Đo thật]**, **[Khuyến nghị]**, **[Quyết định user]**.

## 1. Mục tiêu và phạm vi

Trong phạm vi: `geocodeCandidates` (truy vấn thứ hai, Photon dự phòng, cầu dao), `suggestDestinations` (dự phòng LocationIQ), `plan-draft-service` (tra theo tên gốc, phân loại lỗi, log), `isPlanDraftUsable`, trang xem bản nháp (mục địa điểm chưa tìm thấy), test, docs.

Ngoài phạm vi: đổi prompt hay schema AI; đổi nhà cung cấp geocoding; lưu điểm không tìm thấy vào Trip; `searchPlaces` (ô tìm khi gõ, vẫn chỉ Photon); tra song song; trợ lý (chỉ hưởng timeout và cầu dao của Photon dự phòng).

## 2. Quyết định

| #    | Quyết định                                                                                                                                                                                                                                                                                                                                                                    | Nguồn                                                 |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| F-D1 | Mỗi điểm dừng: LocationIQ theo `searchQuery`; không có kết quả dùng được (404, rỗng, hoặc mọi kết quả ngoài bán kính) thì LocationIQ **lần hai theo tên gốc** `"<name>, <điểm đến>"`; vẫn không thì Photon theo `searchQuery` như hôm nay. **Thay A-D10** (plan 30). LocationIQ nhận một chuỗi tự do, nên là hai request nối tiếp, request thứ hai chỉ khi request đầu trượt. | [Quyết định user] 2026-11-14                          |
| F-D2 | Photon ở vai dự phòng (LocationIQ đã trả lời): timeout **3 s** thay 5 s (E1 plan 34: Photon khỏe mất 1–2 s; con số 2 s nêu trong chat sẽ cắt cả Photon khỏe). Cầu dao: **2 lỗi Photon liên tiếp** thì bỏ qua Photon **60 s** ở những chỗ có nguồn khác (dự phòng của bản nháp/trợ lý, gợi ý điểm đến). Trạng thái theo instance server, không lưu DB.                         | [Quyết định user] (ngắt sớm) + [Khuyến nghị] (con số) |
| F-D3 | Bản nháp không còn điểm nào: nếu có lookup hỏng vì hạ tầng (Photon lỗi hoặc bị cầu dao bỏ qua, LocationIQ không dùng được) thì **503 `GEOCODING_UNAVAILABLE`**; không thì 502 `AI_DRAFT_FAILED`.                                                                                                                                                                              | [Quyết định user] 2026-11-14                          |
| F-D4 | Gợi ý điểm đến: Photon lỗi hoặc cầu dao đang mở thì hỏi LocationIQ (tên tiếng Anh, chỉ thành phố/vùng). Cả hai lỗi thì 503 như hôm nay. **Sửa E-D3** (plan 34): LocationIQ chỉ vào khi Photon hỏng, vẫn tính vào trần 4.500/ngày. Endpoint: `/v1/autocomplete` nếu O1 xác nhận dùng được với key free và dạng response; không thì `/v1/search`.                               | [Quyết định user] 2026-11-14; endpoint [Khuyến nghị]  |
| F-D5 | **Bỏ ngưỡng 50%**: còn ≥ 1 điểm tìm thấy thì trả bản nháp (200). 0 điểm thì lỗi theo F-D3.                                                                                                                                                                                                                                                                                    | [Quyết định user] 2026-11-14                          |
| F-D6 | Điểm AI đề xuất mà không tìm thấy (hoặc quá xa) hiện **ở cuối lịch trình**, nhóm theo ngày, là gợi ý để người dùng tự thêm sau khi tạo Trip. Hộp cảnh báo đầu trang chỉ còn một dòng tóm tắt. Không đưa vào `snapshot` (không có tọa độ); `PlanDraftDto.dropped` đã có đủ dữ liệu, **DTO không đổi**.                                                                         | [Quyết định user] 2026-11-14 (đề xuất của user)       |
| F-D7 | Log (không bao giờ có query): `geocode` thêm `via: "name"` khi câu trả lời đến từ truy vấn tên gốc và `photon: "failed" \| "skipped"`; `plan_draft` thêm `nameLookups`, `nameFound`, `photonFailed`, `photonSkipped`.                                                                                                                                                         | [Khuyến nghị]                                         |

## 3. Hiện trạng [Đã xác minh trong repo]

- `planning/server/place-search-service.ts`: `geocodeCandidates` gọi LocationIQ, rồi Photon khi `no_result`/`outside_radius`; lỗi Photon ở nhánh này thành `[]`. `fetchPhoton` timeout 5 s. `suggestDestinations` chỉ gọi Photon (`lang=en`).
- `community/server/plan-draft-service.ts`: `geocodeItem` một lookup theo `item.searchQuery`; `PHOTON_ERROR_STREAK_LIMIT` chỉ đếm khi cả LocationIQ và Photon lỗi; `geocodePacer` 550 ms, lỗi quá hạn ném từ pacer.
- `community/domain/plan-draft.ts`: `isPlanDraftUsable` = kept > 0 và kept ≥ 50% (`PLAN_DRAFT_MIN_KEPT_RATIO`).
- `community/ui/draft/plan-draft-preview.tsx`: đã liệt kê `draft.dropped` trong hộp "Check before you create" ở đầu trang; người dùng chưa từng thấy nó trong sự cố vì bản nháp bị bỏ.
- LocationIQ free: 5.000 request/ngày, 2/giây, 60/phút; một credit cho mỗi lần gọi bất kỳ API nào; cache tối đa 48 h. Autocomplete: `GET https://api.locationiq.com/v1/autocomplete`, `limit` 1–20, `tag=place:city,...`, `accept-language` mặc định `en`. Docs không nói rõ gói free có autocomplete, không nói body khi không khớp [Đã xác minh trong docs chính thức] → kiểm ở O1.

## 4. Thiết kế

### 4.1 `geocodeCandidates` (B1)

- `GeocodeOptions` thêm: `alternateQuery?: string` (truy vấn LocationIQ thứ hai), `beforeAlternate?: () => Promise<void>` (nhịp của người gọi, để không vượt 2 request/giây), `onOutcome?` báo `{ via, photon }` cho người gọi đếm.
- Thứ tự khi LocationIQ bật và còn trần ngày: (1) LocationIQ `q`; dùng được thì trả. (2) Có `alternateQuery` khác `q` và còn trần ngày: chờ `beforeAlternate`, LocationIQ `alternateQuery`; có kết quả trong bán kính (hoặc có kết quả, khi không có `withinKm`) thì trả, `source: "locationiq"`, `via: "name"`. LocationIQ lỗi ở bước này thì coi như trượt. (3) Photon `q` với timeout 3 s nếu cầu dao đóng; có kết quả thì trả `photon_fallback`. (4) Không thì trả kết quả LocationIQ tốt nhất đang có (kết quả ngoài bán kính của bước 1 để người gọi báo `TOO_FAR`, hoặc rỗng).
- Cầu dao Photon (module-level): lỗi → đếm; ≥ 2 liên tiếp → mở 60 s; thành công → về 0. Chỉ bỏ qua Photon khi có nguồn khác; `searchPlaces` và đường Photon-only luôn gọi. Có hàm reset cho test.
- LocationIQ không dùng được hoặc hết trần ngày: như hôm nay (Photon 5 s, lỗi thì `GEOCODING_UNAVAILABLE`).

### 4.2 `suggestDestinations` (B1)

Photon trước, timeout 3 s khi LocationIQ bật (5 s khi không có nguồn khác), cầu dao áp dụng. Photon lỗi hoặc bị bỏ qua và LocationIQ bật, còn trần ngày: hỏi LocationIQ, map sang `DestinationSuggestionDto` bằng `toDestinationSuggestion` (chỉ `region`/`city`, gộp nhãn trùng, tối đa 5). LocationIQ cũng lỗi → `GEOCODING_UNAVAILABLE`. Log `destination_suggest` `{ source, durationMs }` khi dùng dự phòng.

### 4.3 `plan-draft-service` và domain (B2)

- `geocodeItem` truyền `alternateQuery` = `name` + `", " + destination.name` (bỏ phần điểm đến nếu `name` đã chứa nó; bỏ qua nếu trùng `searchQuery` sau chuẩn hóa) và `beforeAlternate` = lấy một ô của pacer.
- Pacer đổi thành hàm lấy ô (`pace()`); lỗi quá hạn 270 s phải thoát ra ngoài, không bị tính là lỗi Photon của một điểm.
- `isPlanDraftUsable` = `keptItemCount > 0`; xóa `PLAN_DRAFT_MIN_KEPT_RATIO`.
- Phân loại theo F-D3; log theo F-D7.

### 4.4 Trang xem bản nháp (F1)

- Sau các bảng ngày, trước dòng ghi nguồn: mục "Suggested, but not on the map" liệt kê theo ngày từng điểm trong `draft.dropped` với lý do (`not found on the map` / `too far from <destination>`) và câu "Add them yourself after you create the trip."
- Hộp "Check before you create": thay danh sách bằng một dòng "N places couldn't be placed on the map — see the end of the itinerary" (link xuống mục trên). Ngày trống và sở thích chưa có điểm giữ nguyên.
- Chữ lỗi 502/503 giữ nguyên.

## 5. Rủi ro

| Rủi ro                                                       | Xử lý                                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Truy vấn tên gốc trả một nơi trùng tên ở chỗ khác            | Chỉ nhận kết quả trong bán kính điểm đến (`withinKm`), như hôm nay                               |
| Tăng số request LocationIQ (tối đa 2/điểm)                   | Chỉ khi request đầu trượt; nhịp 550 ms; trần 4.500/ngày giữ nguyên, hết trần thì bỏ bước tên gốc |
| Bản nháp chỉ còn 1–2 điểm                                    | Hiện đủ danh sách điểm thiếu và nút "Generate again" (đã có)                                     |
| Cầu dao theo instance không chia sẻ giữa các instance Vercel | Chấp nhận: mỗi instance tốn tối đa 2 lần timeout                                                 |
| Autocomplete không dùng được với key free                    | O1 kiểm; dùng `/v1/search`                                                                       |

## 6. Task và test

```text
O1 (kiểm giả thuyết tên gốc và autocomplete bằng request LocationIQ thật, ghi fixture)
  → B1 (planning: truy vấn thứ hai, Photon 3 s, cầu dao, gợi ý dự phòng)
  → B2 (community: tên gốc, pacer, bỏ ngưỡng, phân loại lỗi, log)
  → F1 (mục điểm chưa tìm thấy ở cuối lịch trình)
  → V1 (verifier) → O2 (docs, closeout)
```

- **O1:** 8 cặp `searchQuery`/`name` trong `PLAN_DRAFT_EXAMPLE_RESPONSE` qua LocationIQ thật (≤ 20 request): đếm số tìm thấy theo từng cách. Một request autocomplete thật: status, dạng body, body khi không khớp.
- **B1 — unit:** bước 1 dùng được thì không gọi thêm; bước 2 chỉ khi trượt, có chờ `beforeAlternate`, trùng `q` thì bỏ; kết quả tên gốc ngoài bán kính không được nhận; Photon dự phòng 3 s; cầu dao mở sau 2 lỗi, đóng lại sau 60 s hoặc khi thành công; đường Photon-only không bị cầu dao chặn; gợi ý: Photon lỗi → LocationIQ, cả hai lỗi → 503; log không có query/key.
- **B2 — unit:** điểm trượt `searchQuery` được cứu bằng tên gốc; nhịp ≥ 550 ms giữa mọi request LocationIQ; quá hạn vẫn 503; 1/14 điểm → 200; 0 điểm + Photon hỏng → 503; 0 điểm, không lỗi hạ tầng → 502; các trường log mới.
- **F1 — unit:** mục cuối lịch trình có đủ điểm và lý do, nhóm theo ngày; dòng tóm tắt ở hộp cảnh báo; không có điểm rớt thì không hiện. E2E `plan-draft` vẫn qua.
- **V1:** gates đầy đủ, integration đầy đủ, E2E `plan-draft`, build; không log query/key; hợp đồng route/DTO/mã lỗi không đổi.
- **E1 (cần user đồng ý, dùng quota AI free):** `plan-draft-eval` 13 ca, so tỷ lệ giữ điểm và thời gian với E1 của plan 34.

## 7. Triển khai

Không migration, không env mới. Gộp `wave-f/wf` → `main` → push (deploy production) khi user đồng ý. Smoke: một bản nháp Đà Lạt 3 ngày và một bản Tokyo 3 ngày; đọc `plan_draft` (`nameLookups`, `nameFound`, `photonFailed`, `photonSkipped`, `geocodeMs`). Rollback: revert merge commit.

## 8. Kết quả

Thực hiện 2026-11-14 trên `wave-f/wf` (từ `main` @ `cb56fef`).

| Task       | Kết quả                                                                                                                                                                                                                                                              | Bằng chứng                                                                      |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| O1         | Giả thuyết đúng: `searchQuery` tìm 15/20, tên gốc 18/20, một trong hai 19/20 (tên gốc cứu 4/5 điểm trượt). `/v1/autocomplete` dùng được với key free: 200, mảng JSON, 404 `Unable to geocode` khi không khớp; phải gửi `accept-language=en` mới ra "Tokyo", "Hanoi". | `97c70cc`; `draft-name-lookup-eval.provider.test.ts` 1 passed (45 request thật) |
| B1         | `alternateQuery` + `beforeAlternate`, Photon dự phòng 3 s, cầu dao 2 lỗi / 60 s, `locationIqDestinations` (autocomplete) cho gợi ý điểm đến                                                                                                                          | `9aa4356`; planning server 98/98                                                |
| B1 đo thật | 20 cặp qua `geocodeCandidates` thật: **20/20** (15 lần đầu, 4 nhờ tên gốc, 1 nhờ Photon), tổng 13,7 s, chậm nhất 2,6 s                                                                                                                                               | `-t "routed"` 1 passed                                                          |
| B2         | Tra theo tên gốc, pacer cấp ô cho từng request, bỏ ngưỡng 50%, 503 khi 0 điểm và bản đồ lỗi, log `nameLookups`/`nameFound`/`photonFailed`/`photonSkipped`                                                                                                            | `07b9a7b`; `plan-draft-service.test.ts` + domain 90/90                          |
| F1         | Mục "Suggested, but not on the map" sau lịch trình, nhóm theo ngày; hộp cảnh báo còn một dòng có link                                                                                                                                                                | `3922f99`; `ui/draft` 47/47                                                     |
| Gates      | `typecheck` 0, `lint` 0 lỗi (1 cảnh báo có sẵn ở `scripts/measure/measure.mjs`), `format:check` sạch, `test:unit --maxWorkers=2` **1005/1005** (106 file), `check-client-boundary` 0 leak, dynamic import 1/1, `build` exit 0, `git diff --check` sạch               | chạy 2026-11-14                                                                 |

| Integration | 21 file, **255/255** sau khi user bật Docker | `corepack pnpm test:integration` |
| E2E | `plan-draft` 1 passed (21,4 s) | `corepack pnpm test:e2e src/test/e2e/plan-draft.spec.ts` |
| V1 | **PASS**, không Blocker/Major; 5 Minor: đếm trần ngày trước khi lấy ô pacer ở lượt hết hạn (không đáng kể), bộ đếm lỗi Photon không reset khi cầu dao tự đóng (một lỗi mở lại ngay), REPO-MAP đã tái tạo, số dòng import động trong AGENTS.md cũ (320 → 316, 171 → 129), retry 429 ngoài pacer (có từ trước) | handoff của verifier, 2026-11-14 |
| E1 | **Chỉ 3/13 ca đo được**: Hà Nội 12/12 giữ, 24,8 s (AI 14,9 s, geocode 9,2 s); Hội An 7/7, 14,4 s; Sa Pa 7/7, 9,4 s. 10 ca còn lại `AI_UNAVAILABLE` ngay ở bước AI (cả lần thử lại 5 ca cách nhau 20 s): nghi hết hạn mức Gemini free trong ngày, chưa xác nhận. Không có ca nào mất điểm; chưa so được p50 với Wave E | `plan-draft-eval.provider.test.ts`, 2 lần chạy |

- E1 chạy lại 2026-11-14 (nhịp 9 s): **13/13 OK, 0 AI_UNAVAILABLE**; 12 ca 2–4 ngày trung vị **10,4 s** (7,2–15,4 s; Wave E 11,7 s), Đà Nẵng 7 ngày 26,3 s (Wave E 39,8 s); giữ 131/144 điểm (91%): 12/12, 8/8, 10/12, 9/9, 4/5, 7/8, 10/10, 2/8, 16/16, 12/12, 9/10, 8/8, 24/26. Hà Giang 2/8 nay trả bản nháp (trước luôn 502). Lần chạy đầu cùng ngày lỗi `AI_UNAVAILABLE` 15/18 lần: không phải hết hạn mức ngày (chạy lại được), nguyên nhân chưa xác định (không ghi mã lỗi của nhà cung cấp).
- Chưa chạy: O2 (docs `docs/0x`).
- Chưa kiểm: giao diện mục mới trên trình duyệt ở 1440/390 px, sáng/tối (Playwright MCP không kết nối được trong phiên này).
- Lệch so với thiết kế ban đầu: Photon của gợi ý điểm đến cũng dùng timeout 3 s khi LocationIQ bật (§4.2).

## 9. Bổ sung 2026-11-14: Hà Giang (F-D8, F-D9)

[Quyết định user] 2026-11-14, sau khi E1 cho Hà Giang 2/8 điểm. [Đo thật] 8 điểm quen thuộc của Hà Giang trên LocationIQ: mọi truy vấn có ", Hà Giang" trượt 8/8 (tên Anh lẫn tên gốc); chỉ tên gốc 7/8; tên gốc + ", Tuyên Quang" 6/8 (sau sáp nhập tỉnh 2025 địa chỉ trên bản đồ không còn "Hà Giang": suy luận, chưa kiểm ở tỉnh khác). Điểm đến "Hà Giang" trả "Thành phố Hà Giang" trước (bán kính 30 km) trong khi các điểm của vòng Hà Giang cách 58–75 km.

- **F-D8:** `alternateQueries` thay `alternateQuery`: sau `searchQuery` hỏi `"<name>, <điểm đến>"`, rồi **chỉ `<name>`**; bán kính điểm đến vẫn lọc nơi trùng tên. Mỗi request lấy một ô pacer và một lượt trần ngày.
- **F-D9:** bán kính điểm đến (đường tra tự do, không áp dụng khi user chọn gợi ý) dùng extent rộng nhất trong các ứng viên `region`/`city` **chứa** điểm đã chọn; trần 150 km giữ nguyên.
- E1 sau thay đổi (13/13 OK): Hà Giang **7/8** (trước 2/8); tổng giữ 143/151 (95%, trước 131/144 = 91%); trung vị 12 ca 2–4 ngày **14,3 s** (lần chạy trước 10,4 s): geocode trung vị 8,9 s (trước 7,2 s) do thêm request cho điểm trượt, phần còn lại do AI chậm hơn ở lần chạy này (3 ca 7–10 s). Đà Nẵng 7 ngày 37,7 s (trước 26,3 s; 7 lần Photon dự phòng).
- Gates: typecheck, lint (1 cảnh báo có sẵn), format, unit **1007/1007**, client boundary 0 leak. Integration 255/255 và E2E `plan-draft` 1 passed, chạy lại 2026-11-15 trước khi gộp.

## 10. Production sau deploy (log Vercel do user gửi, 2026-11-15) và O2

| Giờ | Điểm đến | Giữ / đề xuất | TOO_FAR | `nameLookups` / `nameFound` | Photon dự phòng | Tổng (geocode) |
| --- | --- | --- | --- | --- | --- | --- |
| 15:41 | gõ tự do | 9 / 10 | 1 | 9 / 5 | 4 | 21,9 s (17,9 s) |
| 15:42 | chọn gợi ý | **1 / 12** | 11 | 12 / 1 | 11 | 32,0 s (28,7 s) |
| 15:44 | chọn gợi ý | 12 / 12 | 0 | 2 / 1 | 1 | 11,8 s (8,7 s) |
| 15:44 | chọn gợi ý | 5 / 10 | 4 | 7 / 0 | 6 | 18,4 s (14,5 s) |

- Không còn 502: cả bốn bản nháp trả 200; `photonFailed` và `photonSkipped` đều 0 (Photon trả lời). Tên điểm đến không có trong log.
- **Đã sửa bằng F-D10 (§11), 2026-11-19.** Ghi chú lúc đó: khi người dùng **chọn gợi ý**, bán kính lấy từ `extent` của gợi ý đó và F-D9 không áp dụng; hai bản nháp chọn gợi ý mất 11/12 và 4/10 điểm vì `TOO_FAR`, và mỗi điểm ngoài bán kính tốn đủ 3 request LocationIQ + Photon (28,7 s tra bản đồ). Bản gõ tự do cùng phiên giữ 9/10.
- User đã xem và duyệt mục "Suggested, but not on the map" trên production (2026-11-15).
- O2 xong 2026-11-15: `docs/01`, `03`, `04`, `05`, `09`, `10`, `13` và `release-runbook.md`.
- Tốc độ trang (đo bằng `curl`, 2026-11-14): TTFB ấm 0,23–0,35 s, lần đầu 2,5–2,9 s; mọi trang trả `Cache-Control: private, no-store` (`X-Vercel-Cache: MISS`). Chưa có plan tối ưu; user chưa quyết.

## 11. F-D10: sàn bán kính 80 km (2026-11-18, quyết định user, phương án 1)

- Thử nghiệm trước (không giữ): áp F-D9 cho gợi ý đã chọn (tra lại chữ của gợi ý, lấy vùng rộng hơn chứa nó). Kiểm thật 7 điểm đến: gợi ý đầu của "Hà Giang" là **"Hà Giang 1 Ward · Tuyen Quang province"** (phường, 30 km) và không có vùng cùng tên rộng hơn; bản nháp thật vẫn giữ 1/9. Chỉ Sa Pa được lợi (30 → 47 km); Ninh Bình, Huế, Đà Nẵng, Tokyo đã 79–150 km. Bỏ vì tốn thêm một lượt tra mà gần như không được gì.
- [Đo thật] sàn tạm 80 km, gợi ý đã chọn, mỗi nơi một bản nháp: Hà Giang 1/9 → **4/7**; Sa Pa **7/9**, 0 `TOO_FAR`.
- **F-D10:** `DEFAULT_REGION_RADIUS.floorKm` 30 → **80** km (gõ tự do và chọn gợi ý). Trần 150 km và sàn 150 km cho vùng không `extent` giữ nguyên. Đánh đổi user chấp nhận: điểm đến nhỏ có thể nhận điểm cách tới 80 km (Hội An có thể nhận điểm ở Đà Nẵng).
- E1 13 ca (gõ tự do) sau F-D10: 8/13 OK, 5 `AI_UNAVAILABLE` ở bước AI (Gemini, không liên quan geocode). 8 ca OK giữ **74/79** (94%), `TOO_FAR` 4: Hà Nội 14/15, Đà Lạt 11/12, Phú Quốc 5/6, Sa Pa 6/7, Cần Thơ 11/11, Hà Giang 6/7, Seoul 13/13, Paris 8/8.
- Integration **255/255** và E2E `plan-draft` 1 passed (2026-11-19, sau khi user bật Docker), rồi gộp và push.
- Test: 4 test plan-draft-service mã hóa 30 km được cập nhật sang 80 km (khoảng cách thử 95–100 km, giữ nguyên ý kiểm tra); domain test ghim `floorKm = 80`.
