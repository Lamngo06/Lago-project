# Lago — Live Social Map, Telemetry & Geo-Photo Widget

> *"Bây giờ bạn đang ở đâu, đi nhanh cỡ nào và trước mắt bạn đang thấy gì?"*

**Lago** hợp nhất trải nghiệm **Bản đồ thời gian thực (Live Telemetry Map)**, **Chia sẻ ảnh tức thời ra Home Screen Widget (Geo-Photo)** và **Chế độ Lập đoàn tạm thời (Trip / Convoy Mode)** trong một ứng dụng Dark-First tối ưu thao tác một tay.

---

## Cấu trúc tài liệu thiết kế

| Tài liệu | Nội dung chính |
| :--- | :--- |
| [01-product-spec-and-mvp-roadmap.md](./docs/01-product-spec-and-mvp-roadmap.md) | Tầm nhìn sản phẩm, nguyên tắc bảo mật & duyệt Store, phân kỳ lộ trình 3 giai đoạn (MVP → Convoy → Recap) và chỉ số KPI. |
| [02-tech-stack-recommendation.md](./docs/02-tech-stack-recommendation.md) | So sánh & tư vấn Tech Stack (Mobile, Map Engine, Backend Realtime, Media Storage, Widget Sync) + ước tính chi phí vận hành theo mốc MAU. |
| [03-system-architecture.md](./docs/03-system-architecture.md) | Kiến trúc tổng thể (Mermaid), cơ chế Adaptive GPS tiết kiệm pin & lọc tốc độ, luồng Dual-Delivery Widget (iOS NSE / Android FCM), Convoy Mode và Privacy tầng Server. |
| [04-database-schema.sql](./docs/04-database-schema.sql) | Schema PostgreSQL + PostGIS hoàn chỉnh cho Supabase, đầy đủ Row Level Security (RLS), trigger chốt vị trí `frozen` và hàm RPC `get_visible_locations()`. |
| [05-execution-roadmap.md](./docs/05-execution-roadmap.md) | Lộ trình thực chiến từng bước (M0 → M8), phân vai AI vs bạn, danh sách tài khoản/SDK cần chuẩn bị theo từng mốc và tiêu chí nghiệm thu (DoD). |

---

## Tóm tắt Tech Stack đề xuất (MVP)

- **Mobile App:** React Native (Expo Dev Client / Prebuild) + TypeScript
- **Map Engine:** `@rnmapbox/maps` (Dark-First custom style; miễn phí tới 25k MAU, bọc lớp `MapAdapter` để dễ chuyển sang MapLibre khi scale)
- **Camera & Media:** `react-native-vision-camera` + React Native Skia (Telemetry Watermark & xuất Recap 9:16 trên máy)
- **Home Screen Widget:** iOS WidgetKit (SwiftUI via `@bacons/apple-targets`) + Android Jetpack Glance (Kotlin)
- **Backend & Realtime:** Supabase (Auth, PostgreSQL + PostGIS, Realtime Broadcast, Edge Functions, `pg_cron`)
- **Lưu trữ ảnh:** Cloudflare R2 (Zero Egress Fee)

---

## Bước tiếp theo đề xuất

1. **Dựng Prototype tương tác (UI/UX):** Mô phỏng Dark Map + Dynamic Live Pin + Camera 1 chạm + Widget preview + Trip Room để kiểm chứng trải nghiệm trực quan.
2. **Khởi tạo dự án MVP:** Tạo monorepo / Expo project + cấu hình Supabase local migration từ `docs/04-database-schema.sql` và Edge Functions cho luồng `geo-photos`.
