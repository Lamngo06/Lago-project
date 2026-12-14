# Lago — Đặc tả Sản phẩm & Lộ trình MVP (Product Spec & Roadmap)

## 1. Tầm nhìn & Định vị (Product Vision)

**Lago** là ứng dụng mạng xã hội bản đồ thời gian thực (**Live Social Map**) kết hợp chia sẻ ảnh tức thời qua **Home Screen Widget** và theo dõi **chỉ số di chuyển** (tốc độ, hướng đi, cung đường).

- **Vấn đề giải quyết:** Trải nghiệm kết nối khi di chuyển đang bị phân mảnh giữa 3 nhóm ứng dụng: định vị (Zenly/Jagat), ảnh Widget (Locket) và theo dõi hành trình thể thao (Strava).
- **Câu hỏi cốt lõi Lago trả lời:** *"Bây giờ bạn đang ở đâu, đi nhanh cỡ nào và trước mắt bạn đang thấy gì?"*
- **Hai ngữ cảnh cốt lõi:**
  1. **Daily Circle (24/7):** Nhóm bạn thân / couple (2–15 người) kết nối nhẹ nhàng mỗi ngày qua Widget màn hình chính và bản đồ trạng thái.
  2. **Trip / Convoy Mode (Tạm thời):** Nhóm đi phượt, chạy xe đường trường, du lịch tự túc tạo phòng nhanh bằng QR/PIN, tự động giải tán sau chuyến đi để bảo vệ quyền riêng tư.

---

## 2. Nguyên tắc sản phẩm & Quy tắc duyệt Store (Design & Policy Guardrails)

Trước khi code, toàn bộ đội phát triển cần tuân thủ 4 ràng buộc sống còn sau:

1. **Privacy-by-Design (Xử lý ở Server):** Chế độ `Blurred` và `Frozen` **bắt buộc** phải được áp dụng ngay tại tầng Backend/Database trước khi trả tọa độ về máy bạn bè. Tuyệt đối không gửi tọa độ thật xuống client rồi mới làm mờ bằng UI.
2. **An toàn giao thông & App Store Compliance:**
   - Không khuyến khích cầm điện thoại chụp ảnh khi đang tự lái xe tốc độ cao.
   - Khi phát hiện vận tốc `> 15 km/h`, giao diện Camera hiển thị xác nhận nhanh một lần (*"Tôi là hành khách / Không đang lái xe"*) hoặc gợi ý chụp khi dừng xe. Điều này giảm rủi ro bị Apple App Review / Google Play từ chối vì lý do an toàn giao thông.
3. **Minh bạch quyền Background Location:**
   - Apple & Google kiểm duyệt rất gắt quyền `Always Allow Location`.
   - Phải có màn hình giải thích giá trị rõ ràng (pre-permission prompt) trước khi bật hộp thoại hệ thống, kèm thông báo rõ khi nào app đang chia sẻ vị trí và cách bật `Ghost Mode` trong 1 chạm.
4. **Pin là tính năng số 1:**
   - Nếu app đốt quá 8–10% pin/ngày khi chạy nền, người dùng sẽ gỡ ngay trong tuần đầu. Mọi quyết định về tần suất GPS phải ưu tiên tiết kiệm pin (xem chi tiết tại [03-system-architecture.md](./03-system-architecture.md)).

---

## 3. Phân kỳ lộ trình phát triển (Phased Roadmap)

Để tránh ôm đồm và ra mắt sản phẩm kiểm chứng thực tế nhanh nhất (8–10 tuần cho bản thử nghiệm kín), Lago được chia thành **3 giai đoạn rõ ràng**:

### Phase 1 — Core MVP: "Daily Circle & Live Geo-Photo" (Tuần 1–8)
*Mục tiêu: Chứng minh vòng lặp hằng ngày (Daily Retention) cho nhóm couple & bạn thân 2–10 người.*

| Phân hệ | Tính năng trong Phase 1 (In-Scope) | Để lại Phase sau (Out-of-Scope) |
| :--- | :--- | :--- |
| **Auth & Social Graph** | Đăng nhập SĐT/Apple/Google, tạo profile, kết bạn qua username/link mời, giới hạn vòng tròn tối đa 20 bạn. | Nhóm chat phức tạp, danh bạ tự động sync nặng. |
| **Live Telemetry Map** | Dark Map toàn màn hình, Dynamic Live Pin (`still` / `riding`, mũi tên heading, nhãn `km/h`, đổi màu viền khi `> 60 km/h`), `% pin` + trạng thái sạc, trạng thái mất sóng, vệt đường đi 1–2h gần nhất, khoảng cách đường chim bay khi chạm avatar. | Chỉ đường turn-by-turn, ước tính ETA giao thông phức tạp (dùng khoảng cách + ước tính đơn giản trước). |
| **Geo-Photo & Widget** | Camera 1 chạm (chỉ chụp trực tiếp, không chọn thư viện), Telemetry Watermark (tốc độ, quận/đường, giờ — bật/tắt được), Dual-Delivery (ghim lên Map 24h + đẩy ra Home Screen Widget), thả cảm xúc nhanh 1 chạm (`🔥 ❤️ ⚠️ 👀`). | Walkie-Talkie ghi âm 5–10s, quay video ngắn. |
| **Privacy & Battery** | 3 chế độ vị trí (`Live`, `Blurred` ~500m–1km, `Frozen`) cho mặc định và riêng từng người bạn; `Sleep Mode` tự động khi cắm sạc đứng yên lâu. | Tự động lập lịch ẩn vị trí theo khung giờ. |

### Phase 2 — Convoy & Real-time Interaction: "Trip / Convoy Mode" (Tuần 9–14)
*Mục tiêu: Mở khóa tăng trưởng lan tỏa theo nhóm (Group Acquisition) qua các chuyến đi cuối tuần.*

- **Trip / Convoy Room:** Tạo phòng 1 chạm, sinh mã PIN 6 ký tự + QR Code; tham gia phòng mà không cần kết bạn vĩnh viễn.
- **Đội hình & An toàn thông minh:**
  - Cảnh báo tách đoàn khi thành viên cách trưởng đoàn/nhóm chính quá ngưỡng cài đặt (ví dụ `> 2 km`).
  - Cảnh báo dừng bất thường khi xe đang chạy bỗng đứng yên `> 5–10 phút`.
  - Quick Waypoints: thả pin tạm thời trên bản đồ chung (`Trạm xăng`, `Quán nghỉ`, `Đường xấu/ngập`, `Kẹt xe`) tự hết hạn sau 2–4 giờ.
  - Tự động giải tán phòng khi trưởng đoàn kết thúc hoặc sau 24h không hoạt động.
- **Walkie-Talkie nhanh (5–10s):** Giữ nút mic gửi voice clip nén (Opus/AAC) phát nhanh trong phòng hoặc với bạn thân.
- **Khoảng cách đường bộ & ETA:** Tích hợp routing API nhẹ khi chạm vào bạn bè.

### Phase 3 — Viral Loop & Retention: "Trip Recap & Monetization" (Tuần 15–20)
*Mục tiêu: Tạo nội dung chia sẻ tự nhiên lên TikTok/IG Story và chuẩn bị mô hình doanh thu.*

- **Auto Trip Detection:** Tự gom hành trình khi di chuyển liên tục `> 5 km` rồi dừng `> 30 phút`.
- **Trip Recap Card:** Thống kê quãng đường, Max/Avg Speed, tổng thời gian, timeline toàn bộ Geo-Photo trên cung đường.
- **Export 9:16 Infographic / Video:** Xuất ảnh/video nền dark map vẽ nét cung đường + ảnh chụp dọc đường để đăng TikTok/Instagram Story kèm watermark Lago.
- **Gợi ý gói Lago+ (Freemium — không chặn tính năng cốt lõi):**
  - Lưu trữ lịch sử hành trình & Geo-Photo quá 24h (nhật ký không giới hạn).
  - Giao diện bản đồ & kiểu Widget cao cấp, khung Recap 9:16 độc quyền.
  - Phòng Trip Room không giới hạn số thành viên (miễn phí tối đa 8–10 người/phòng).

---

## 4. Chỉ số đo lường thành công (MVP KPIs)

| Chỉ số | Mục tiêu giai đoạn Beta (100–500 người dùng đầu) | Ý nghĩa |
| :--- | :--- | :--- |
| **D7 Retention** | `≥ 35%` | Người dùng có thực sự giữ app sau 1 tuần cài Widget không? |
| **Widget Install Rate** | `≥ 65%` người dùng active thêm Widget lên Home Screen | Widget là mỏ neo retention lớn nhất của Daily Circle. |
| **Geo-Photos / Active User / Ngày** | `≥ 1.5` ảnh/ngày | Xác nhận tính năng chụp ảnh dọc đường có tạo thói quen. |
| **Tỷ lệ tiêu thụ pin chạy nền** | `< 6%` pin / 24h (sử dụng hằng ngày bình thường) | Ranh giới sống còn để không bị gỡ app. |
| **Độ trễ cập nhật Widget** | `< 15 giây` (khi online) | Đảm bảo cảm giác "tức thời" như Locket. |

---

## 5. Tài liệu tiếp theo

- Tư vấn chọn công nghệ & ước tính chi phí: [02-tech-stack-recommendation.md](./02-tech-stack-recommendation.md)
- Kiến trúc hệ thống & xử lý kỹ thuật chuyên sâu: [03-system-architecture.md](./03-system-architecture.md)
- Cấu trúc bảng dữ liệu & bảo mật RLS: [04-database-schema.sql](./04-database-schema.sql)
