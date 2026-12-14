# Lago — Tư vấn & Lựa chọn Tech Stack

Tài liệu này phân tích các lựa chọn công nghệ dựa trên **4 bài toán kỹ thuật khó nhất của Lago**:
1. Chạy **Background Location + Activity Recognition** ổn định, ít hao pin trên cả iOS và Android.
2. Hiển thị **Dark Map mượt 60fps** với nhiều avatar động, mũi tên heading, vệt đường đi và bong bóng ảnh.
3. Đẩy ảnh ra **Home Screen Widget** (iOS WidgetKit & Android Jetpack Glance) gần như tức thời.
4. Đồng bộ **Realtime vị trí & sự kiện** với chi phí thấp cho giai đoạn MVP và dễ mở rộng về sau.

---

## 1. Lựa chọn nền tảng Mobile App

| Tiêu chí | **React Native (Expo CNG / Dev Client)** *(Khuyến nghị)* | **Flutter** | **Native (SwiftUI + Kotlin)** |
| :--- | :--- | :--- | :--- |
| **Tốc độ làm MVP (1–2 dev)** | Rất nhanh (1 codebase TS, chia sẻ logic/type với Backend). | Rất nhanh (1 codebase Dart, UI mượt ổn định). | Chậm gấp ~1.8–2x (phải duy trì 2 codebase). |
| **Home Screen Widget (iOS/Android)** | Viết Widget bằng SwiftUI (iOS) & Kotlin/Glance (Android) tích hợp cực gọn qua **Expo Config Plugins** (ví dụ `@bacons/apple-targets`, `react-native-android-widget`). | Hỗ trợ tốt qua package `home_widget` (vẫn viết UI Widget bằng SwiftUI & Kotlin). | Tốt nhất (100% native), không qua cầu nối. |
| **Background Location & Pin** | Xuất sắc nếu dùng thư viện chuyên dụng (`react-native-background-geolocation` hoặc Expo Location + native task). | Xuất sắc (`flutter_background_geolocation` — cùng hãng Transistor Software với RN). | Tốt nhất, kiểm soát hoàn toàn CoreLocation / FusedLocationProvider. |
| **Map 60fps & Custom Pins** | Rất tốt với `@rnmapbox/maps` hoặc `@maplibre/maplibre-react-native` + Reanimated 3. | Tốt với `mapbox_maps_flutter` / `maplibre_gl` (nhưng custom interactive marker phức tạp đôi khi cần xử lý layer kỹ hơn RN). | Xuất sắc. |
| **Camera 1 chạm (Zero-Friction)** | Rất mạnh với `react-native-vision-camera` (mở siêu nhanh, hỗ trợ gắn watermark/Skia frame tốt). | Tốt với `camera` / `camerawesome`. | Xuất sắc. |
| **Hệ sinh thái & tuyển dev** | Rất lớn (TypeScript), đồng bộ tuyệt đối với Supabase Edge Functions / Next.js web landing. | Lớn, mạnh về animation mượt. | Đắt đỏ hơn cho startup giai đoạn sớm. |

### Khuyến nghị chốt cho Mobile:
- **Lựa chọn số 1 (Recommended): React Native + Expo (Prebuild / Development Build)** dùng TypeScript.
  - *Lưu ý quan trọng:* **Không dùng Expo Go** vì Lago bắt buộc cần Native Modules (Mapbox/MapLibre, VisionCamera, Background Geolocation, iOS WidgetKit Extension, Android Glance Widget). Hãy dùng **Expo Prebuild (CNG)** + **EAS Build**.
- **Lựa chọn thay thế rất tốt:** **Flutter**, nếu bản thân bạn hoặc team đã thành thạo Dart/Flutter sẵn (lợi thế tốc độ ban đầu của kỹ năng sẵn có quan trọng hơn chênh lệch công cụ).

> **Lưu ý về thư viện Background Geolocation:**
> Thư viện `react-native-background-geolocation` (của Transistor Software) có phí bản quyền cho Android khi lên production (~$299–$399 một lần), nhưng tiết kiệm hàng tháng công sức xử lý các lỗi vặt của OEM Android (Xiaomi, Oppo, Samsung kill app chạy nền) và tích hợp sẵn thuật toán nhận diện chuyển động (`still` / `on_foot` / `in_vehicle`) giúp tiết kiệm pin vượt trội. Giai đoạn dev miễn phí 100%, chỉ mua khi phát hành.

---

## 2. Lựa chọn Map Engine (Bản đồ Dark-First)

| Map Engine | Ưu điểm | Nhược điểm | Khuyến nghị |
| :--- | :--- | :--- | :--- |
| **Mapbox GL** | Dark style siêu đẹp (tùy biến từng lớp đường, tòa nhà bằng Mapbox Studio), hỗ trợ 3D, pitch, heading mượt, SDK mobile trưởng thành nhất. Miễn phí **25.000 MAU/tháng** cho Mobile Maps SDK. | Quá 25k MAU giá tăng nhanh (~$4–$5 / 1.000 MAU). | **Tốt nhất cho MVP & Beta** (0đ tới 25k MAU, thẩm mỹ vượt trội cho Dark-First). |
| **MapLibre + OpenFreeMap / Protomaps** | Mã nguồn mở, không bị khóa vendor, tự host vector tiles trên Cloudflare R2 chi phí gần như bằng 0 khi scale lớn. | Cần tự tinh chỉnh Dark style kỹ hơn; cần tự lo geocoding (reverse geocoding lấy tên đường/quận). | **Phương án tối ưu chi phí khi vượt 25k MAU** (API tương thích gần giống Mapbox GL nên dễ chuyển đổi). |
| **Google Maps** | Dữ liệu địa điểm (POI) tại Việt Nam chi tiết nhất. | Tùy biến Dark UI & custom animated pin kém linh hoạt hơn Mapbox; điều khoản bản quyền chặt; chi phí cao hơn. | Chỉ cân nhắc nếu cần search POI sâu; không tối ưu bằng Mapbox cho Live Social Map. |

**Chiến lược đề xuất:**
- Dùng **Mapbox SDK** trong MVP để có giao diện Dark Map đẹp tức thì và miễn phí dưới 25.000 MAU.
- Bọc toàn bộ code bản đồ sau một lớp abstraction mỏng (`MapAdapter`) để khi tăng trưởng mạnh có thể chuyển sang **MapLibre + Protomaps (host trên R2)** mà không phải viết lại nghiệp vụ.
- Dùng **Reverse Geocoding** nhẹ (Mapbox Geocoding hoặc Nominatim/Photon cache theo lưới tọa độ) chỉ khi người dùng **chụp Geo-Photo** (không gọi liên tục khi đang chạy xe để tiết kiệm chi phí).

---

## 3. Lựa chọn Backend, Realtime & Lưu trữ ảnh

| Thành phần | Công nghệ đề xuất | Lý do chọn cho Lago |
| :--- | :--- | :--- |
| **Database chính** | **Supabase (PostgreSQL + PostGIS)** | PostGIS xử lý khoảng cách, bán kính làm mờ (`Blurred`), cảnh báo tách đoàn (`> 2km`) trực tiếp bằng SQL siêu nhanh và chính xác. **Row Level Security (RLS)** bảo vệ quyền riêng tư ở cấp dòng dữ liệu. |
| **Realtime (Live Map)** | **Supabase Realtime (Broadcast + Postgres Changes)** | Dùng **Broadcast** (WebSocket in-memory, không ghi đĩa liên tục) cho luồng tọa độ tần suất cao trong Trip Room hoặc khi cả 2 đang mở map; kết hợp ghi **Postgres** định kỳ (mỗi 15–30s hoặc khi đổi trạng thái) để lưu trạng thái cuối + breadcrumb. |
| **Backend Logic** | **Supabase Edge Functions (Deno/TS)** | Xử lý tạo Presigned URL upload ảnh, gửi Push Notification / Silent Push cập nhật Widget, tạo/kết thúc Trip Room, và tính toán Trip Recap. |
| **Lưu trữ ảnh & Voice** | **Cloudflare R2** | **Miễn phí phí băng thông tải ra (Zero Egress Fee)** — cực kỳ quan trọng vì 1 ảnh Geo-Photo được gửi tới 5–15 bạn bè và tải lại nhiều lần trên Widget & Map. Hỗ trợ Lifecycle Rule tự xóa ảnh hết hạn nếu cần. |
| **Push Notification & Widget Sync** | **FCM (Android) + APNs (iOS)** trực tiếp từ Edge Function (hoặc qua **OneSignal / Expo Push**) | Cần toàn quyền gửi **APNs Silent Push / Notification Service Extension** (`mutable-content: 1`) và FCM Data-only high-priority message để đánh thức Widget tải ảnh mới ngay cả khi app đang đóng. |

> **Tại sao chọn Supabase thay vì Firebase cho Lago?**
> 1. **PostGIS:** Các bài toán địa lý (khoảng cách giữa các xe trong Convoy, lọc bạn bè trong khung nhìn, tính chiều dài cung đường Trip Recap) cực kỳ tự nhiên với PostgreSQL + PostGIS, còn Firestore rất yếu về truy vấn không gian (geospatial).
> 2. **Privacy Enforcement:** View & RLS của PostgreSQL giúp ẩn/làm mờ tọa độ thực trước khi dữ liệu rời khỏi server dễ dàng và an toàn hơn.
> 3. **Chi phí đọc/ghi:** Cập nhật GPS liên tục dễ khiến hóa đơn write-ops của Firestore tăng vọt nếu không tách sang Realtime Database.

---

## 4. Stack tổng hợp khuyến nghị (Lago MVP Stack)

```text
Mobile App:      React Native (Expo Dev Client / TypeScript)
UI & Animation:  NativeWind (Tailwind) + React Native Reanimated 3 + Gesture Handler + Skia (watermark & recap)
Map:             @rnmapbox/maps (Dark Custom Style)
Camera:          react-native-vision-camera
Location:        react-native-background-geolocation (hoặc expo-location trong giai đoạn prototype nội bộ)
Widgets:         iOS WidgetKit (SwiftUI via @bacons/apple-targets) + Android Jetpack Glance (Kotlin)
State & Cache:   Zustand + TanStack Query + MMKV (storage siêu nhanh, chia sẻ được qua App Group cho Widget)
Backend:         Supabase (Auth, Postgres + PostGIS, Realtime, Edge Functions, pg_cron)
Media Storage:   Cloudflare R2 (ảnh WebP nén ~80–150KB, ảnh thumbnail ~20KB cho Widget)
Push / Sync:     FCM + APNs (Native Silent/Mutable Push cho Widget)
Analytics/Crash: Sentry + PostHog
```

---

## 5. Ước tính chi phí vận hành hạ tầng (Ước lượng theo quy mô)

Giả định mỗi người dùng hoạt động trung bình gửi 2 ảnh/ngày (~120KB/ảnh) và di chuyển ~45 phút/ngày:

| Mốc quy mô | Supabase | Cloudflare R2 | Mapbox SDK | Push / Monitoring | **Tổng ước tính / tháng** |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Beta (< 1.000 MAU)** | $0 (Free tier) | $0 (Free 10GB) | $0 (< 25k MAU) | $0 (Free tiers) | **$0 – $5 / tháng** |
| **Launch (10.000 MAU)** | $25 (Pro) | ~$2 – $5 | $0 (< 25k MAU) | $0 – $20 | **~$30 – $50 / tháng** |
| **Scale (100.000 MAU)** | ~$150 – $300 (Compute + Realtime) | ~$15 – $30 | Chuyển sang MapLibre + R2 (~$20) *(thay vì ~$350 Mapbox)* | ~$50 | **~$250 – $400 / tháng** |

*Chi phí bản quyền 1 lần duy nhất lúc launch:* Apple Developer ($99/năm), Google Play ($25 một lần), giấy phép `background-geolocation` cho Android (~$300 một lần nếu dùng).
