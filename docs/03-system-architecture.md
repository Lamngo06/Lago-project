# Lago — Kiến trúc Hệ thống (System Architecture)

Tài liệu này mô tả thiết kế kỹ thuật cho 5 bài toán cốt lõi của Lago:
1. Kiến trúc tổng thể Mobile + Backend + Widget
2. Cơ chế **Adaptive GPS Sampling & Lọc nhiễu tốc độ** (tiết kiệm pin)
3. Luồng **Dual-Delivery Geo-Photo** (Map Pin + Home Screen Widget tức thời)
4. Luồng **Trip / Convoy Mode** (cảnh báo tách đoàn, dừng bất thường, auto-expire)
5. Cơ chế **Privacy Enforcement ở tầng Server** (`Live`, `Blurred`, `Frozen`, `Sleep`)

---

## 1. Sơ đồ Kiến trúc Tổng thể (High-Level Architecture)

```mermaid
flowchart LR
    subgraph Mobile["Mobile Client (iOS & Android)"]
        UI["Map & Camera UI (React Native)"]
        BG["Background Location & Activity Engine"]
        Filter["Speed & Kalman Filter + Offline Queue"]
        Widget["Home Screen Widget (WidgetKit / Glance)"]
        SharedStore["Shared Storage (App Group / SharedPrefs)"]
        NSE["Push Extension (iOS NSE / Android FCM Service)"]

        UI --> SharedStore
        BG --> Filter
        NSE --> SharedStore
        SharedStore --> Widget
    end

    subgraph Cloud["Backend & Infrastructure"]
        Auth["Supabase Auth"]
        DB["PostgreSQL + PostGIS + RLS"]
        RT["Supabase Realtime (Broadcast & Changes)"]
        EF["Supabase Edge Functions"]
        Cron["pg_cron (Auto-expire & Cleanup)"]
        R2["Cloudflare R2 + CDN (WebP Photos)"]
        Push["APNs (iOS) & FCM (Android)"]
    end

    UI <--> Auth
    UI <--> RT
    Filter -->|"Batch HTTP / RPC (15-60s)"| DB
    Filter -->|"Live Broadcast (2-5s khi mo map/convoy)"| RT
    UI -->|"1. Xin Presigned URL"| EF
    UI -->|"2. Upload truc tiep"| R2
    EF --> DB
    EF --> Push
    Push -->|"Silent / Mutable Push"| NSE
    Cron --> DB
```

### Nguyên tắc tách 2 luồng dữ liệu vị trí (Hot Path vs Cold Path)
Một sai lầm phổ biến ở các app bản đồ là ghi thẳng mọi gói GPS 2 giây/lần vào Database → nghẽn I/O và tốn chi phí. Lago tách thành **2 kênh**:
- **Hot Path (In-Memory Realtime Broadcast):** Khi ít nhất 1 người bạn đang mở bản đồ hoặc đang trong `Trip Room`, client phát sự kiện nhẹ (`lat, lng, speed, heading, battery`) qua kênh WebSocket Broadcast mỗi **3–5 giây**. Dữ liệu này đi thẳng qua RAM, độ trễ `< 300ms`, không đánh vào ổ đĩa DB.
- **Cold Path (Persistent State & Breadcrumbs):** Client chỉ gọi RPC cập nhật `live_locations` và chèn điểm vào `location_breadcrumbs` định kỳ mỗi **20–60 giây** (hoặc khi đổi hướng đột ngột `> 25°` / đổi trạng thái / đi được `> 100m`).

---

## 2. Adaptive GPS Sampling & Lọc nhiễu tốc độ (Battery & Telemetry Engine)

### A. Máy trạng thái tiết kiệm pin (Adaptive State Machine)

```mermaid
stateDiagram-v2
    [*] --> Still
    Still --> Walking: "Gia toc ke + GPS >= 3 km/h"
    Still --> Riding: "Activity = in_vehicle / >= 12 km/h"
    Still --> Sleep: "Cam sac & dung yen > 30 phut"
    Sleep --> Still: "Rut sac hoac co chuyen dong"
    Walking --> Riding: "Van toc >= 12 km/h (10s lien tuc)"
    Walking --> Still: "Van toc < 2 km/h trong 2 phut"
    Riding --> Still: "Van toc < 3 km/h trong 3 phut"
    Riding --> ConvoyActive: "Dang tham gia Trip Room"
    ConvoyActive --> Riding: "Roi / Ket thuc Trip Room"
```

| Trạng thái | Độ chính xác GPS | Tần suất lấy mẫu GPS | Tần suất đồng bộ Server | Trạng thái hiển thị Pin |
| :--- | :--- | :--- | :--- | :--- |
| **Sleep (`zZz`)** | Tắt GPS hoàn toàn (chỉ nghe significant change / rút sạc) | Không ping | Khi thức dậy | Avatar có icon `zZz`, tiết kiệm pin tối đa |
| **Still (`< 3 km/h`)** | Low / Geofence bán kính 80–100m | Khi rời vùng geofence | Heartbeat pin mỗi 15 phút | Avatar tĩnh + nhãn nơi ở/dừng |
| **Walking (`3–12 km/h`)** | Balanced (~15m) | Mỗi 15–20 giây | Mỗi 30–60 giây | Avatar di chuyển + hướng đi |
| **Riding (`>= 12 km/h`)** | High (~5–10m) | Mỗi 5 giây | 15–30s (DB) / 3–5s (Broadcast nếu có người xem) | Mũi tên heading + `km/h`; viền cam/đỏ nếu `> 60 km/h` |
| **Trip / Convoy Active** | Best for Navigation (~5m) | Mỗi 3 giây | 15s (DB) / 3s (Broadcast) | Toàn đoàn thấy mượt theo thời gian thực |

### B. Thuật toán lọc nhiễu tốc độ (Speed Smoothing)
GPS thô trên điện thoại thường xuất hiện gai tốc độ (ví dụ đang đứng đèn đỏ bỗng nhảy lên `78 km/h` do phản xạ tín hiệu tòa nhà). Client áp dụng bộ lọc 3 bước trước khi hiển thị và gửi lên server:
1. **Lọc độ chính xác ngang (`horizontalAccuracy`):** Bỏ qua mẫu GPS có sai số `> 35m` khi tính tốc độ.
2. **Kiểm tra gia tốc vật lý (Sanity Clamp):** Nếu vận tốc tăng đột ngột `> 45 km/h` trong vòng 1 giây (phi thực tế với xe máy/ô tô thông thường), đánh dấu là ngoại lệ (outlier) và loại bỏ.
3. **Exponential Moving Average (EMA) / 1D Kalman Filter:**
   $$v_{\text{smooth}} = \alpha \cdot v_{\text{raw}} + (1 - \alpha) \cdot v_{\text{prev}} \quad (\alpha \approx 0.35)$$
   - Nếu `v_smooth < 3 km/h` → ép về `0 km/h` và gán `activity_type = 'still'` để tránh avatar bị trôi/giật khi đứng yên.

### C. Xử lý mất sóng 4G (Offline Buffer & Signal Loss)
- Nếu mất mạng khi đang đi đường đèo/hầm, client lưu các điểm breadcrumb vào **SQLite/MMKV cục bộ** (tối đa 500 điểm) và tự đồng bộ lại hàng loạt khi có mạng (phục vụ vẽ lại đúng cung đường cho Trip Recap).
- Trên máy bạn bè, nếu `now() - updated_at > 5 phút` (và không ở chế độ `Sleep` / `Frozen`), UI tự làm mờ pin và hiển thị *"Mất tín hiệu X phút trước tại vị trí này"*.

---

## 3. Luồng Dual-Delivery Geo-Photo & Cập nhật Home Screen Widget

Đây là luồng tạo cảm giác "kỳ diệu" cho Lago — ảnh chụp phải xuất hiện trên cả **Bản đồ** lẫn **Màn hình chính (Widget)** của bạn bè trong vòng vài giây.

```mermaid
sequenceDiagram
    participant A as "App Nguoi gui (A)"
    participant EF as "Edge Function (photo-pipeline)"
    participant R2 as "Cloudflare R2"
    participant DB as "Postgres + Realtime"
    participant Push as "APNs / FCM"
    participant B_NSE as "May ban be (B) - Push Extension"
    participant B_W as "Widget Man hinh chinh (B)"

    A->>A: "Chup anh -> Nen WebP (full ~120KB + thumb ~20KB)"
    A->>EF: "POST /geo-photos/init (lat, lng, speed, trip_room_id)"
    EF-->>A: "Tra Presigned Upload URLs (full + thumb) + location_name"
    A->>R2: "PUT anh WebP len R2"
    A->>EF: "POST /geo-photos/commit (photo_id)"
    EF->>DB: "INSERT geo_photos (expires_at = +24h)"
    DB-->>B_W: "Realtime event -> Hien Geo-Pin tren Ban do (neu dang mo app)"
    EF->>Push: "Gui Push (mutable-content / data-only) kem thumb_url + distance"
    Push->>B_NSE: "Danh thuc Extension (ke ca khi app dang dong)"
    B_NSE->>R2: "Tai nhanh thumb ~20KB (trong < 2s)"
    B_NSE->>B_NSE: "Luu vao App Group / SharedPrefs"
    B_NSE->>B_W: "Goi WidgetCenter.reloadAllTimelines() / Glance update"
    B_W->>B_W: "Hien thi anh moi + khoang cach ngay tren Home Screen"
```

### Bí quyết vượt giới hạn Home Screen Widget trên iOS & Android
- **Trên iOS (WidgetKit):** Apple giới hạn số lần Widget tự tải mạng nền. Do đó **không để Widget tự gọi API lấy ảnh**. Thay vào đó:
  1. Server gửi Push Notification có cờ `"mutable-content": 1` (chứa URL ảnh thumbnail ~20KB, tên người gửi, tọa độ chụp, tốc độ).
  2. **Notification Service Extension (Swift)** trên máy người nhận chạy ngầm, tải ảnh thumbnail về lưu vào thư mục dùng chung **App Group**, tính khoảng cách so với vị trí gần nhất đã cache của người nhận, rồi gọi `WidgetCenter.shared.reloadTimelines(ofKind: "LagoPhotoWidget")`.
  3. Widget chỉ việc đọc ảnh từ ổ đĩa cục bộ App Group → hiển thị tức thì, gần như không trượt ngân sách refresh của iOS.
- **Trên Android (Jetpack Glance):** Sử dụng **FCM Data-only Message (High Priority)** đánh thức `FirebaseMessagingService`, tải ảnh vào cache cục bộ, lưu metadata vào DataStore/SharedPrefs và gọi `LagoWidget().updateAll(context)`.

---

## 4. Kiến trúc Chế độ Chuyến đi / Lập đoàn (Trip / Convoy Mode)

### Vòng đời phòng Trip Room
1. **Khởi tạo:** Chủ phòng tạo bản ghi `trip_rooms` với `room_code` 6 ký tự dễ đọc (loại bỏ ký tự dễ nhầm như `0/O`, `1/I`) và deep-link QR (`lago://trip/ABC234`).
2. **Tham gia tạm thời:** Thành viên quét QR → thêm vào `trip_members`. Khi ở trong cùng phòng `status = 'active'`, chính sách RLS tự động cấp quyền đọc vị trí `live` của nhau trong suốt chuyến đi mà **không tạo bản ghi trong bảng `friendships`**.
3. **Phát hiện tách đoàn & Dừng bất thường (Worker / Edge Cron mỗi 60 giây):**
   - **Tách đoàn:** Dùng PostGIS tính khoảng cách giữa từng thành viên với vị trí trưởng đoàn (hoặc tâm nhóm `ST_Centroid`). Nếu `distance > separation_threshold_m` (mặc định 2.000m) liên tiếp 2 lần kiểm tra → đẩy Push cho trưởng đoàn (có cooldown 10 phút/thành viên để tránh spam).
   - **Dừng bất thường:** Nếu thành viên có lịch sử đang chạy (`> 15 km/h` trong 10 phút trước) nhưng bỗng đứng yên tại chỗ `> 7 phút` và cách nhóm chính `> 500m` → gắn cờ `anomaly_status = 'stopped'` trên bản đồ đoàn.
4. **Quick Waypoints:** Thành viên thả pin (`fuel`, `rest`, `hazard`, `traffic`) kèm tọa độ hiện tại; waypoint tự hết hạn sau 3 giờ hoặc khi phòng kết thúc.
5. **Tự động giải tán:** Khi trưởng đoàn bấm "Kết thúc" hoặc job `pg_cron` phát hiện `last_activity_at < now() - interval '24 hours'`, chuyển `status = 'ended'` → RLS lập tức thu hồi quyền đọc `live_locations` của các thành viên không phải bạn bè. Toàn bộ ảnh trong phòng vẫn được giữ cho thành viên xem lại trong **Trip Recap**.

---

## 5. Privacy Enforcement ở tầng Server (Bảo mật vị trí tuyệt đối)

Tuyệt đối **không** cho client query trực tiếp bảng `live_locations` của người khác. Thay vào đó, client luôn đọc qua SQL View / RPC `get_visible_locations()` (xem cài đặt cụ thể trong [04-database-schema.sql](./04-database-schema.sql)):

1. **Xác định chế độ hiệu lực (Effective Privacy):**
   - Nếu đang chung một `trip_room` đang `active` → hiệu lực là `live` (người dùng được báo rõ trước khi vào phòng).
   - Ngược lại, kiểm tra `friendships.custom_privacy`: nếu khác `'default'` thì dùng nó, nếu là `'default'` thì dùng `users.privacy_mode`.
2. **Áp dụng biến đổi dữ liệu tại Database:**
   - `live`: Trả đúng `(lat, lng, speed_kmh, heading, battery_level, is_charging, activity_type)`.
   - `blurred`: Làm tròn/dịch tọa độ theo lưới ô ~700m (sử dụng nhiễu giả ngẫu nhiên ổn định theo giờ `hash(user_id, date_trunc('hour', now()))` để vòng tròn không nhảy loạn xạ làm lộ tâm thật), đồng thời ép `speed_kmh = NULL`, `heading = NULL` và chặn truy cập `location_breadcrumbs`.
   - `frozen`: Trả về cặp `(frozen_lat, frozen_lng, frozen_at)` đã chốt từ lúc người dùng bật chế độ đóng băng, ẩn tốc độ và không cập nhật thêm.
   - `sleep`: Trả về vị trí dừng cuối kèm cờ `is_sleeping = true`.

---

## 6. Kiến trúc Trip Recap & Xuất 9:16 (Phase 3)

- **Phát hiện tự động chuyến đi:** Job chạy định kỳ (hoặc xử lý trên client khi chuyển sang trạng thái `still > 30 phút`) quét `location_breadcrumbs` chưa gắn `trip_id`. Nếu tổng chiều dài đường đi `ST_Length(path::geography) > 5000m` → tạo bản ghi `trips` kèm polyline đã rút gọn (`ST_Simplify` để nhẹ dung lượng), `max_speed`, `avg_speed`, `duration_sec` và liên kết các `geo_photos` chụp trong khung thời gian đó.
- **Render ảnh/video 9:16 ngay trên thiết bị (Client-side Rendering):** Dùng **React Native Skia** + snapshot dark map để vẽ cung đường + các ảnh Geo-Photo + thống kê trực tiếp trên điện thoại người dùng → không tốn chi phí server GPU render video, xuất nhanh trong 1–2 giây.
