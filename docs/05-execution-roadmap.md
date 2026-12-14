# Lago — Lộ trình Thực chiến Từng bước (M0 → M8)

Tài liệu này là **bản đồ thực thi** từ số 0 đến khi phát hành app Lago lên điện thoại thật và Store, được thiết kế thực tế cho **máy phát triển Windows** kết hợp làm việc cùng **AI coding assistant**.

---

## 1. Thẳng thắn về Hạn chế của AI & Phân vai thực tế

Để dự án không bị đứt gãy giữa chừng, ta cần chốt rõ **ranh giới việc nào AI làm được 100% và việc nào bắt buộc bạn phải thao tác**:

| Hạng mục | AI làm trực tiếp | Bạn cần thao tác / chuẩn bị |
| :--- | :--- | :--- |
| **Code & Kiến trúc** | Viết 100% code TypeScript (React Native/Expo), SwiftUI (iOS Widget), Kotlin (Android Widget), SQL/RLS, Supabase Edge Functions, unit test. | Review, chạy test trên máy thật và phản hồi lỗi thực tế. |
| **Tài khoản, Billing & API Keys** | Không thể tự đăng ký tài khoản, vượt CAPTCHA, nhập thẻ thanh toán hay đăng nhập hộ. | Tạo tài khoản (Supabase, Mapbox, Expo, Cloudflare, Firebase, Apple/Google) và dán các key vào file `.env` cục bộ. |
| **Build iOS trên Windows** | Không chạy được Xcode/iOS Simulator trên Windows. | Dùng **EAS Build** (build đám mây của Expo, có gói miễn phí) để build file cài lên **iPhone thật**, hoặc dùng máy Mac nếu có. |
| **Build & Debug Android** | Viết lệnh và fix lỗi build Gradle/SDK. | Cài **Android Studio** (lấy `adb` + SDK) hoặc dùng EAS Build cài thẳng file `.apk` lên điện thoại Android thật. |
| **Tải Asset, Font, Map Style** | Có thể tạo icon/ảnh minh họa cơ bản hoặc viết style JSON mẫu. | Thiết kế/duyệt App Icon, tải font bản quyền (nếu dùng), tùy chỉnh màu Dark Map trên trình duyệt **Mapbox Studio** theo gu thẩm mỹ của bạn. |
| **Test thực tế ngoài đường (Field Test)** | Không thể tự cầm máy đi ngoài đường đo GPS/pin/4G. | Cầm 2 điện thoại thật đi thử ngoài đường, chụp màn hình + gửi log lỗi về để AI chỉnh thuật toán lọc tốc độ & pin. |
| **Duyệt App Store / Google Play** | Soạn chính sách quyền riêng tư, mô tả app, kịch bản quay video giải trình. | Tự quay video màn hình chứng minh tính năng Background Location và bấm nộp duyệt trên App Store Connect / Play Console. |

### Quy tắc làm việc dài hơi (chống AI quên ngữ cảnh)
1. **Không làm 1 phát tất cả:** Mỗi buổi làm việc chỉ tập trung xong **1 Milestone (hoặc 1 nửa Milestone)** có kết quả chạy được rõ ràng.
2. **Mọi quyết định & tiến độ lưu vào file trong repo:** Đánh dấu `[x]` ngay trong file này sau mỗi bước hoàn tất. Khi mở cuộc trò chuyện mới, chỉ cần nói *"Đọc `docs/05-execution-roadmap.md` và làm tiếp mục tiếp theo"*.
3. **Không cài trước những thứ chưa dùng:** Mốc nào cần tài khoản/SDK nào thì mới tạo ở mốc đó (ví dụ: Apple Developer $99 chỉ cần khi tới **M5/M6**, chưa cần mua ở M0).

---

## 2. Hiện trạng máy phát triển & Danh sách cần chuẩn bị

### Đã kiểm tra trên máy Windows hiện tại
- [x] `Node.js`, `npm`, `npx` — Đã cài sẵn.
- [x] `Git` — Đã cài sẵn.
- [ ] `Android Studio` (kèm Android SDK + `adb`) — **Chưa cài** *(cần nếu test Android qua cáp USB; nếu dùng EAS Cloud Build cài `.apk` thì không bắt buộc ngay từ ngày 1)*.
- [ ] `Docker Desktop` — **Chưa cài** *(không bắt buộc nếu dùng trực tiếp **Supabase Cloud Free Tier** — khuyến nghị dùng Cloud Free Tier cho nhẹ máy!)*.
- [ ] Điện thoại thật để test: Cần ít nhất **1 điện thoại Android hoặc iPhone** (tốt nhất là 2 máy hoặc rủ thêm 1 người bạn ở mốc M2–M6 để test 2 người thấy nhau trên bản đồ).

### Bảng tài khoản & dịch vụ cần tạo (theo đúng thứ tự mốc)

| Mốc cần dùng | Dịch vụ | Chi phí giai đoạn MVP | Mục đích |
| :--- | :--- | :--- | :--- |
| **M0** | **Expo (expo.dev)** | Miễn phí | Build app Native (EAS Build) cho Android/iOS từ máy Windows. |
| **M1** | **Supabase** | Miễn phí (Free Tier) | Database PostgreSQL + PostGIS, Auth, Realtime, Edge Functions. |
| **M2** | **Mapbox** | Miễn phí (< 25k MAU) | Bản đồ Dark Mode 60fps & Reverse Geocoding tên đường/quận. |
| **M4** | **Cloudflare (R2)** | Miễn phí (10GB, 0đ egress) | Lưu ảnh Geo-Photo WebP & thumbnail cho Widget. *(Cần thẻ Visa/Master để kích hoạt gói $0).* |
| **M5** | **Firebase (FCM)** | Miễn phí | Gửi Push Data-only đánh thức Android Widget. |
| **M5–M6** | **Apple Developer** | **$99 / năm** | Bắt buộc nếu muốn cài app lên iPhone lâu dài (TestFlight), chạy APNs Push & iOS WidgetKit. *(Nếu test Android trước hoàn toàn có thể hoãn mua tới M6!)* |
| **M8** | **Google Play Console** | **$25 (1 lần duy nhất)** | Phát hành bản Beta/chính thức cho Android. |

> **Mẹo tối ưu chi phí giai đoạn đầu:** Nếu bạn có sẵn điện thoại **Android**, hãy làm trọn vẹn **M0 → M5 trên Android trước** với chi phí hạ tầng **$0**. Khi bản Android đã mượt và chắc chắn hướng đi, mới đầu tư Apple Developer ($99/năm) để hoàn thiện build iOS WidgetKit + TestFlight!

---

## 3. Lộ trình thực hiện chi tiết (M0 → M8)

### M0 — Chuẩn bị môi trường & Khởi tạo Codebase (1–2 ngày)
*Mục tiêu: Có khung app Lago chạy được trên điện thoại thật dưới dạng Expo Development Build.*

- [x] **Bạn làm:** Tạo tài khoản miễn phí tại `expo.dev` và đăng nhập bằng lệnh `npx eas-cli login`.
- [ ] **Bạn làm (tùy chọn nhưng khuyên dùng):** Cài Android Studio (hoặc tải tối thiểu Android Platform Tools để có `adb` cài app nhanh qua USB).
- [x] **AI làm:** Khởi tạo project **Expo (TypeScript)** trong thư mục `mobile/` và migration SQL trong `supabase/migrations/0001_initial_schema.sql`, cài các gói lõi (`expo-dev-client`, `expo-location`, `expo-battery`, `expo-haptics`, `@supabase/supabase-js`, `zustand`), cấu hình `.env.example` và `eas.json` xuất `.apk`.
- [x] **AI + Bạn làm:** Chạy bản build Development Client đầu tiên bằng EAS Build (`npx eas-cli build --profile development --platform android`) và cài lên điện thoại Android thật.
- **Definition of Done (DoD):** Mở app Lago trên điện thoại thật thấy màn hình Dark UI khởi động, đọc được GPS/tốc độ/% pin thật, hot-reload hoạt động khi AI sửa code.

---

### M1 — Backend lõi, Auth & Privacy Server-Side (Tuần 1)
*Mục tiêu: Đăng nhập được, kết bạn được và chứng minh cơ chế ẩn/làm mờ tọa độ hoạt động ở server.*

- [x] **Bạn làm:** Tạo 1 project mới trên **Supabase Cloud**.
- [x] **Bạn làm:** Chạy file `supabase/migrations/0001_initial_schema.sql` (+ patch `0002_profile_rpc_and_grants.sql`) trong Supabase SQL Editor, tắt `Confirm email` tạm thời lúc dev và copy `Project URL` + `anon key` vào `mobile/.env`.
- [x] **AI làm:** Hoàn thiện `supabase/migrations/0001_initial_schema.sql` & `0002_profile_rpc_and_grants.sql`, code màn hình Đăng nhập/Đăng ký (`AuthScreen`), thiết lập Profile (`ProfileSetupScreen`), vòng tròn bạn bè (`FriendsModal` có chỉnh quyền riêng tư từng người) và bảng `PrivacyModal` đồng bộ thẳng lên Supabase.
- [x] **Bạn + AI test:** Đăng nhập thành công trên Android thật, tạo profile và vào trang chủ Lago.
- **DoD:** Hai tài khoản trên 2 máy (hoặc 1 máy + 1 giả lập) đăng nhập, kết bạn thành công và đổi chế độ `Live / Blurred / Frozen` phản ánh đúng dữ liệu trả về từ DB.

---

### M2 — Dark Map & Dynamic Live Pin (Tuần 2)
*Mục tiêu: Màn hình chính Dark Map 100% toàn màn hình + Thumb-Zone UI + Avatar động.*

- [x] **AI làm:** Cài `@maplibre/maplibre-react-native` v11.5.2 (miễn phí 100%, không cần API key/thẻ Mapbox) + `expo-task-manager` và cấu hình quyền GPS chạy nền trong `app.json`.
- [x] **AI làm:** Dựng nền Dark Vector Map toàn màn hình (`LagoMapView` dùng CARTO Dark Matter GL), vệt đường đi GeoJSON, nút recenter `⌖` và cụm nút **Thumb-Zone UI** ở 1/3 dưới.
- [x] **AI làm:** Code `DynamicLivePin` (đứng yên / di chuyển + mũi tên heading + `km/h` / viền đỏ `> 60 km/h` / mất sóng `> 5p` / vòng tròn tím `Blurred` / `% pin`) và `PeerDetailModal` (khoảng cách, ETA, thả emoji nhanh).
- [ ] **Bạn làm:** Build lại file `.apk` 1 lần bằng EAS Build (vì có module Native mới: MapLibre + TaskManager) rồi cài đè lên máy Android thật để xem bản đồ tối 60fps!
- **DoD:** Mở map thấy bản đồ tối mượt 60fps, avatar của bạn và 1 người bạn hiển thị đúng vị trí, % pin, tốc độ và khoảng cách.

---

### M3 — Background GPS, Lọc tốc độ & Breadcrumbs (Tuần 3)
*Mục tiêu: Chạy ngầm không chết app, tốc độ mượt không giật, vẽ vệt đường đi 1–2h.*

- [x] **AI làm:** Tích hợp Location Tracking chạy nền Android Foreground Service (`backgroundLocationTask.ts` + `expo-task-manager`), tự dừng ping khi bật `Sleep Mode` và nút bật/tắt ngay trong `PrivacyModal`.
- [x] **AI làm:** Cài đặt bộ lọc nhiễu tốc độ 3 bước (`TelemetryFilter`), bộ đệm mất sóng 4G (`offlineBreadcrumbQueue.ts`, tối đa 500 điểm, flush batch qua `insert_breadcrumbs_batch`).
- [x] **AI làm:** Tách **Hot Path** (Supabase Realtime Broadcast mỗi 3s + thả Emoji trực tiếp, có khóa chống rò rỉ nếu bật Blurred/Frozen cho bất kỳ bạn nào) và **Cold Path** (ghi DB mỗi 20s + vẽ vệt đường 2 giờ của cả mình và bạn bè `Live` qua `get_recent_breadcrumbs`).
- [ ] **Bạn làm (SQL + Field Test #1):** Chạy [0003_m3_breadcrumbs_rpc.sql](../supabase/migrations/0003_m3_breadcrumbs_rpc.sql) trên Supabase, cài bản `.apk` M2/M3 mới lên điện thoại Android và cầm ra đường test thực tế 15–20 phút.
- **DoD:** Tốc độ hiển thị sát đồng hồ xe (sai số `< 3–4 km/h`), dừng đèn đỏ tự về `0 km/h`, không nhảy tọa độ loạn xạ, pin tiêu thụ ổn định.

---

### M4 — Camera 1 chạm, Geo-Photo & Storage (Tuần 4)
*Mục tiêu: Chụp ảnh tức thời 1 chạm, gắn Telemetry Watermark, ghim lên Map 24h & thả emoji.*

- [x] **AI làm:** Tạo migration [0004_m4_geo_photos.sql](../supabase/migrations/0004_m4_geo_photos.sql) khởi tạo bucket `geo-photos` (Supabase Storage miễn phí $0 cho MVP, dễ chuyển sang Cloudflare R2 khi scale) + 3 RPC (`create_geo_photo`, `get_visible_geo_photos`, `toggle_photo_reaction`).
- [x] **AI làm:** Code `photoService.ts` nén ảnh thành 2 bản (`full` 1080px + `thumb` 360px sẵn cho M5 Widget), reverse geocode lấy tên đường/quận bằng Android native geocoder ($0) và đồng bộ Realtime `new_geo_photo`.
- [x] **AI làm:** Code `CameraCaptureModal` (chỉ chụp trực tiếp, không mở thư viện ảnh, bật/tắt Telemetry Watermark, cảnh báo an toàn tốc độ `> 15 km/h`), `GeoPhotoModal` (xem ảnh + thả cảm xúc `🔥 ❤️ ⚠️ 👀`) và bong bóng ảnh Geo-Pin ngay trên `LagoMapView`.
- [ ] **Bạn làm:** Chạy `0004_m4_geo_photos.sql` trong Supabase SQL Editor → bấm nút tròn giữa trên điện thoại Android để chụp & ghim thử bức Geo-Photo đầu tiên!
- **DoD:** Chụp ảnh từ máy A → trong `< 4 giây` bong bóng ảnh xuất hiện đúng vị trí trên bản đồ máy B; máy B thả tim, máy A nhận phản hồi tức thì.

---

### M5 — Home Screen Widget & Push Tức thời (Tuần 5–6)
*Mục tiêu: Ảnh mới chụp tự nhảy ra màn hình chính của bạn bè kèm khoảng cách — ngay cả khi app đang đóng.*

- [x] **AI làm (Android Widget):** Code `LagoPhotoWidget.tsx` (ảnh Geo-Photo tràn viền, tên người gửi, khoảng cách `km`, Telemetry Watermark, nút `↻` làm mới & chạm mở thẳng app), `widgetTaskHandler.tsx` (tự làm mới khi app đóng), `widgetStorage.tsx` (Dual-Delivery + nút **Ghim Widget 1 chạm** `requestPinWidget`), cấu hình plugin trong `app.json`.
- [x] **AI làm (Push Pipeline):** Tạo [0005_m5_device_tokens.sql](../supabase/migrations/0005_m5_device_tokens.sql), dịch vụ [pushService.ts](../mobile/src/services/pushService.ts) và Supabase Edge Function [push-geo-photo/index.ts](../supabase/functions/push-geo-photo/index.ts).
- [ ] **Bạn làm (Build `.apk` có Widget):** Chạy `0005_m5_device_tokens.sql` trên Supabase và build lại file `.apk` 1 lần bằng EAS Build để cài đặt Android Widget Provider thật lên máy!
- [ ] **Tùy chọn (Push khi tắt hẳn app):** Khi muốn nhận thông báo đẩy từ xa qua FCM, tạo project Firebase miễn phí tải `google-services.json` đặt vào `mobile/` và deploy Edge Function `push-geo-photo`.
- **DoD:** Tắt hẳn app trên máy B, máy A chụp 1 ảnh → trong `< 15 giây` ảnh mới kèm khoảng cách hiển thị trên Widget màn hình chính máy B; chạm vào Widget mở thẳng ảnh trong app.

---

### M6 — Hoàn thiện Ghost Mode & Closed Beta (Tuần 7–8)
*Mục tiêu: Đóng gói bản MVP hoàn chỉnh (Phase 1) cho 5–15 người thật dùng thử 1 tuần.*

- [ ] **AI làm:** Hoàn thiện UI chỉnh Privacy riêng từng bạn bè (`Live / Blurred / Frozen`), chế độ `Sleep Mode (zZz)` tự động khi cắm sạc đứng yên, và luồng xin quyền Location rõ ràng chuẩn Apple/Google.
- [ ] **AI làm:** Tích hợp Sentry (bắt crash tự động) và PostHog (đo 5 chỉ số KPI của MVP).
- [ ] **Bạn làm (Field Test #2 — Closed Beta):** Gửi bản build cho 5–15 bạn bè/couple dùng hằng ngày trong 7 ngày. Thu thập phản hồi về: độ hao pin 24h, độ ổn định Widget, cảm giác riêng tư.
- **DoD:** Đạt mục tiêu Beta: không crash nghiêm trọng, hao pin nền `< 6–8%/ngày`, người dùng thực sự giữ Widget trên màn hình chính sau 7 ngày.

---

### M7 — Phase 2: Trip / Convoy Mode & Walkie-Talkie (Tuần 9–12)
*Mục tiêu: Mở khóa tính năng đi phượt / chạy xe theo đoàn không cần kết bạn vĩnh viễn.*

- [x] **AI làm:** Tạo migration [0006_m7_trip_convoy_walkie.sql](../supabase/migrations/0006_m7_trip_convoy_walkie.sql) (RPC tạo/vào phòng mã PIN 6 ký tự, thả Quick Waypoints hết hạn 3h, tự giải tán sau 24h & bucket `voice-notes`).
- [x] **AI làm:** Code `TripRoomModal.tsx` + `QrCodeSvg.tsx` (tạo phòng PIN 6 số + mã QR thật `lago://trip/XXXXXX`, quét QR vào đoàn trực tiếp bằng camera, danh sách đội hình, nút giải tán đoàn cho trưởng đoàn).
- [x] **AI làm:** Code `detectConvoyAnomalies` (cảnh báo tách đoàn `> 1–5 km` & dừng bất thường `>= 6 phút`), dải **Quick Waypoints** (`⛽ Trạm xăng`, `☕ Quán nghỉ`, `⚠️ Đường xấu`, `🚦 Kẹt xe`) ghim thẳng lên `LagoMapView`.
- [x] **AI làm:** Code **Walkie-Talkie 10s** (`WalkieHoldButton.tsx` + `walkieService.ts` dùng `expo-audio`) gắn trong cả `TripRoomModal` (phát cho cả đoàn) lẫn `PeerDetailModal` (phát riêng cho bạn thân), kèm banner `▶ Phát ngay` khi có tin nhắn thoại tới.
- [ ] **Bạn làm (SQL + Field Test #3):** Chạy `0006_m7_trip_convoy_walkie.sql` trong Supabase SQL Editor rồi test tạo phòng, quét QR, thả điểm đường xấu và giữ nút bộ đàm trên máy Android thật.
- **DoD:** Cả đoàn thấy đội hình mượt, cảnh báo tách đoàn nổ đúng, thả điểm báo đường xấu hiện ngay cho xe sau, kết thúc phòng tự ngắt chia sẻ vị trí.

---

### M8 — Phase 3: Trip Recap 9:16 & Phát hành Store (Tuần 13–16)
*Mục tiêu: Viral Loop chia sẻ TikTok/IG Story và đưa Lago lên Google Play / App Store.*

- [x] **AI làm:** Tạo migration [0007_m8_trip_recaps.sql](../supabase/migrations/0007_m8_trip_recaps.sql) (`save_trip_recap` rút gọn polyline `ST_SimplifyPreserveTopology`, `get_my_trip_recaps` tự ghép Geo-Photo theo chuyến, `delete_trip_recap`).
- [x] **AI làm:** Code `recapService.ts` (tính km, Max/Avg Speed, thời gian, quy tắc tự nhận diện chuyến đi `> 5 km` + dừng `> 30 phút`), `RecapCard916.tsx` (poster 9:16 nền tối vẽ cung đường SVG phát sáng + ảnh dọc đường) và `TripRecapModal.tsx` xuất PNG qua `react-native-view-shot` + chia sẻ thẳng qua `expo-sharing`.
- [ ] **Bạn làm (SQL & Test):** Chạy `0007_m8_trip_recaps.sql` trên Supabase và thử xuất thẻ mẫu 9:16 chia sẻ sang TikTok / IG Story / Zalo.
- [ ] **AI + Bạn làm (Release):** Chuẩn bị trang Privacy Policy, Terms of Service, ảnh chụp màn hình Store, quay video giải trình quyền `Background Location` và nộp duyệt Google Play + Apple App Store.
- **DoD:** App qua vòng kiểm duyệt và có mặt trên Store.

---

## 4. Trạng thái hiện tại & Bước tiếp theo

- [x] **M0.5 — Interactive Web Prototype:** Đã hoàn thành tại `prototype/index.html` (Dark Map 60fps, Dynamic Live Pin, tốc độ > 60 km/h đổi màu, Camera 1 chạm gắn Telemetry Watermark, Android Home Screen Widget preview, Ghost Mode 4 chế độ, Trip/Convoy Mode + Quick Waypoints + Trip Recap 9:16).
- [ ] **M0 — Khởi tạo App thật (Android / Expo Dev Client):** Tạo tài khoản Expo miễn phí, khởi tạo codebase Expo trong repo và build bản Development `.apk` đầu tiên cài lên điện thoại Android thật.
