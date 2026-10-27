# TripShare — Route Optimization

> **Đã bỏ (2026-10-25):** route optimization (M10) không còn trong lộ trình — quyết định của user, thay bằng AI-01 "Plan with AI" (`docs/plans/29-ai-01-plan-draft-plan.md`, D10). Phần dưới giữ làm lịch sử thiết kế; không triển khai.

Tài liệu này định nghĩa stretch feature route optimization cho TripShare v1.

Nguồn tham chiếu:
- `docs/02-erd-final.md`
- `docs/03-api-routes.md`
- `docs/05-services.md`
- `docs/07-realtime-sync.md`

---

# 1. Scope

Route optimization chỉ tối ưu thứ tự ghé các place trong **một ngày** dựa trên khoảng cách địa lý.

Không xét:
- giờ mở cửa;
- traffic;
- travel time;
- visit duration;
- time window;
- multi-day optimization.

Feature chỉ tạo **preview**.

Không ghi trực tiếp vào PostgreSQL hoặc `ItineraryItem.order`.

Apply kết quả đi qua Yjs.

Nếu Trip được clone từ `PublicPlan`, route optimization hoạt động bình thường trên Place và Yjs state mới của Trip clone; không đọc hoặc mutate PublicPlan/Trip nguồn.

---

# 2. Input

API:

```text
POST /api/v1/trips/:tripId/itineraries/:itineraryId/route-preview
```

Input:

```json
{
  "startPlaceId": "place_1",
  "placeIds": [
    "place_1",
    "place_2",
    "place_3",
    "place_4"
  ]
}
```

Rules:
- `startPlaceId` bắt buộc;
- `startPlaceId` phải nằm trong `placeIds`;
- mọi `placeId` phải thuộc đúng Trip;
- mọi Place phải có `latitude` và `longitude`;
- không hard-limit số Place trong v1.

---

# 3. Distance model

Khoảng cách dùng **Haversine distance** từ latitude/longitude.

Không gọi external routing API trong v1.

Haversine dùng để tính khoảng cách đường chim bay giữa hai tọa độ:

```text
distance(A, B)
```

Distance matrix:

```text
for each place A
  for each place B
    matrix[A][B] = haversine(A, B)
```

Unit response:

```text
kilometers
```

---

# 4. Optimization algorithm

TripShare dùng hai bước:

```text
Nearest Neighbor
      ↓
2-opt improvement
```

---

# 5. Nearest Neighbor

Start từ `startPlaceId`.

Mỗi bước:
1. lấy place hiện tại;
2. trong các place chưa đi, chọn place gần nhất;
3. append vào route;
4. tiếp tục cho đến khi hết place.

Pseudo-code:

```text
route = [start]
unvisited = all places except start

while unvisited not empty:
    next = nearest(current, unvisited)
    route.append(next)
    remove next from unvisited
    current = next
```

Output là initial route.

---

# 6. 2-opt improvement

2-opt cải thiện route do Nearest Neighbor tạo ra.

Ý tưởng:

```text
A → B
C → D
```

thử đổi thành:

```text
A → C
B → D
```

bằng cách reverse một segment.

Nếu tổng distance giảm:
- giữ route mới;
- tiếp tục tìm improvement.

Pseudo-code:

```text
bestRoute = nearestNeighborRoute
bestDistance = distance(bestRoute)

repeat:
    improved = false

    for each valid pair (i, j):
        candidate = reverse(bestRoute[i..j])
        candidateDistance = distance(candidate)

        if candidateDistance < bestDistance:
            bestRoute = candidate
            bestDistance = candidateDistance
            improved = true

until no improvement
```

`startPlaceId` phải được giữ cố định ở đầu route.

Không có fixed end place.

---

# 7. Deterministic behavior

Nếu hai candidate có cùng distance, implementation phải dùng tie-break deterministic.

Ví dụ:

```text
placeId
```

Rule:

```text
same input
→ same optimizedOrder
```

---

# 8. Original route

`originalOrder` là thứ tự `placeIds` client gửi lên.

`originalDistanceKm` được tính theo đúng thứ tự này.

`optimizedOrder` là route sau Nearest Neighbor + 2-opt.

---

# 9. Response

Response:

```json
{
  "itineraryId": "itinerary_day_1",
  "startPlaceId": "place_1",
  "originalOrder": [
    "place_1",
    "place_2",
    "place_3",
    "place_4"
  ],
  "optimizedOrder": [
    "place_1",
    "place_3",
    "place_2",
    "place_4"
  ],
  "originalDistanceKm": 18.4,
  "optimizedDistanceKm": 13.1,
  "improvementPercent": 28.8
}
```

Formula:

```text
improvementPercent
=
(originalDistance - optimizedDistance)
/
originalDistance
* 100
```

Nếu:

```text
originalDistance == 0
```

thì:

```text
improvementPercent = 0
```

---

# 10. Apply flow

Route optimization API không mutate Plan.

Flow:

```text
route-preview
    ↓
show optimized route
    ↓
user presses Apply
    ↓
client updates Yjs order
    ↓
normal realtime sync
    ↓
PostgreSQL materialization
```

Permission:

```text
OWNER
→ preview + apply

MEMBER + EDIT
→ preview + apply

MEMBER + VIEW
→ preview only
```

---

# 11. routeOptimizationService

Functions dự kiến:

```ts
previewRoute()
calculateDistanceMatrix()
nearestNeighbor()
twoOpt()
calculateRouteDistance()
```

Service:
- query/validate Place;
- compute;
- return preview.

Service không:
- write Yjs;
- update `ItineraryItem`;
- write PostgreSQL route order.

---

# 12. Complexity

Gọi:

```text
n = số Place
```

Distance matrix:

```text
O(n²)
```

Nearest Neighbor:

```text
O(n²)
```

2-opt:

```text
O(n²)
```

cho mỗi improvement pass.

Trong worst case có thể nhiều pass, nhưng với số Place nhỏ trong một ngày của TripShare, chi phí chấp nhận được.

Không cần hard limit ở v1.

---

# 13. Correctness rules

1. `startPlaceId` luôn ở index `0`.
2. `optimizedOrder` chứa đúng các `placeIds` input.
3. Không duplicate Place.
4. Không bỏ Place.
5. Mọi Place thuộc đúng Trip.
6. Distance không âm.
7. Output deterministic.
8. `optimizedDistanceKm <= originalDistanceKm` trước khi trả kết quả.

Nếu 2-opt không cải thiện route:

```text
optimizedOrder
```

có thể bằng route Nearest Neighbor hoặc original route nếu tốt hơn.

Implementation không được trả route tệ hơn original input.

---

# 14. Edge cases

## 0 place

Reject request hoặc không gọi optimizer từ UI.

## 1 place

```text
originalDistance = 0
optimizedDistance = 0
improvementPercent = 0
```

## 2 places

Giữ start cố định, chỉ có một order hợp lệ.

## Duplicate placeIds

Reject.

## Missing coordinates

Reject.

## startPlaceId không nằm trong placeIds

Reject.

## All coordinates identical

Distance = 0.

---

# 15. Required tests

## Haversine

```text
same coordinates → 0
known coordinate pair → expected distance tolerance
symmetry A-B == B-A
```

## Nearest Neighbor

```text
start fixed
all places included exactly once
nearest candidate selected
deterministic tie
```

## 2-opt

```text
improves crossing route
does not move start
stops when no improvement
does not return worse route
```

## API/service

```text
invalid startPlaceId
duplicate placeIds
place from another Trip
missing coordinates
MEMBER + VIEW can preview
```

## Apply permission

```text
OWNER → allowed
MEMBER + EDIT → allowed
MEMBER + VIEW → denied
```

---

# 16. Evaluation

Metrics:

```text
originalDistanceKm
optimizedDistanceKm
improvementPercent
runtime
```

Optional benchmark dimensions:

```text
number of places
runtime
distance reduction
```

---

# 17. Out of scope v1

Không làm:

```text
opening hours
time-window constraints
traffic
road distance API
travel duration
vehicle mode
fixed end place
multi-day route optimization
global-optimum TSP solver
Google Maps Directions API
OSRM/GraphHopper routing
```

---

# 18. Decisions locked for v1

```text
Algorithm:
Nearest Neighbor + 2-opt

Start:
user-selected Place

End:
not fixed

Distance:
Haversine

External routing API:
none

Mutation:
preview only

Apply:
Yjs write path

Output:
optimizedOrder
originalDistanceKm
optimizedDistanceKm
improvementPercent

Place limit:
none in v1

Goal:
distance improvement,
not guaranteed global TSP optimum
```
