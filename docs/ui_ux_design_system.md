# HỆ THỐNG THIẾT KẾ GIAO DIỆN & TRẢI NGHIỆM (UI/UX DESIGN SYSTEM)

Tài liệu này tổng hợp toàn bộ các thông số thiết kế trực quan (Design Tokens), bảng màu, kiểu chữ, khoảng cách và quy cách dựng component được trích xuất trực tiếp từ file Figma **EngBatle** (File Key: `kEjalSbJ4y5Xib02a8Gkzk`).

---

## 1. BẢNG MÀU CHUẨN (COLOR PALETTE TOKENS)

Hệ thống màu của EngBattle mang phong cách hiện đại, thanh lịch, tập trung vào trải nghiệm học tập và sự tập trung cao độ khi thi đấu.

### 1.1. Màu chủ đạo (Primary & Accent)
* **Primary Blue:** `#2563EB` (Tailwind `blue-600`)  
  *Sử dụng cho:* Nút hành động chính (Primary CTA), viền ô nhập bản dịch active, vòng tròn chỉ báo bước hiện tại.
* **Primary Blue Light:** `#EFF5FF` (Tailwind `blue-50`)  
  *Sử dụng cho:* Nền thẻ ngôn ngữ nguồn, badge trạng thái active nhẹ nhàng.
* **Focus & Border Blue:** `#5988FF`  
  *Sử dụng cho:* Viền focus tinh tế, đường nét liên kết bước.

### 1.2. Màu trung tính & Nền (Neutrals & Backgrounds)
* **Canvas Background:** `#F9FAFB` (Tailwind `gray-50`)  
  *Nền toàn bộ ứng dụng, tạo cảm giác dịu mắt.*
* **Card & Surface Background:** `#FFFFFF` (Trắng tinh)  
  *Nền các khối thẻ chính, có bóng mờ nhẹ hoặc viền sắc nét.*
* **Text Primary (Tiêu đề, chữ chính):** `#111827` (Tailwind `gray-900`)  
  *Độ tương phản cao, rõ ràng, dễ đọc.*
* **Text Muted (Mô tả, chữ phụ, câu ngữ cảnh không active):** `#6B7280` (Tailwind `gray-500`)  
* **Border Standard (Đường viền ngăn cách thẻ):** `#E5E7EB` (Tailwind `gray-200`)  
* **Border Subtle (Đường viền input):** `#D1D5DB` (Tailwind `gray-300`)  
* **Subtle Fill (Nền phụ, avatar circle):** `#F3F4F6` (Tailwind `gray-100`)

### 1.3. Màu trạng thái & Phân loại (Semantic & Feedback)
* **Success Green:** `#065F46` / `#D1FAE5` (Tailwind `emerald-800` / `emerald-100`)  
  *Sử dụng cho:* Badge "Đang thi đấu", "Đã sẵn sàng", "Gợi ý sửa từ AI".
* **Warning / Timer Amber:** `#D97706` / `#F59E0B` (Tailwind `amber-600` / `amber-500`)  
  *Sử dụng cho:* Đồng hồ đếm ngược (`Còn 01:45`), chấm cảnh báo thời gian.
* **AI & Learning Violet:** `#8B5CF6` (Tailwind `purple-500`)  
  *Sử dụng cho:* Biểu tượng tia sáng AI (`sparkles`), nhãn tiêu chí chấm điểm chuyên sâu.

---

## 2. QUY CHUẨN TYPOGRAPHY (TYPOGRAPHY TOKENS)

Toàn bộ ứng dụng sử dụng phông chữ **`Inter, sans-serif`**.

| Tên Token | Cỡ chữ (Size) | Độ dày (Weight) | Chiều cao dòng (Line Height) | Ứng dụng cụ thể |
| :--- | :---: | :---: | :---: | :--- |
| **Heading 1** | `34px` | Bold (`700`) | `1.2em` | Lời chào trang chủ, Tiêu đề kết quả |
| **Heading 2** | `28px` | Regular/Bold | `1.3em` | Mã phòng to (`EB2048`) |
| **Heading 3** | `20px` | SemiBold (`600`) | `1.65em` | **Câu tiếng Việt đang dịch** (Trọng tâm) |
| **Heading 4** | `18px` | SemiBold (`600`) | `1.4em` | Tiêu đề thẻ, Tiêu đề đồng hồ đếm ngược |
| **Body Large** | `16px` | Regular (`400`) | `1.5em` | Văn bản bài đọc, nội dung bản dịch |
| **Body Base** | `14px` | Regular (`400`) | `1.5em` | Mô tả phụ, hướng dẫn thao tác |
| **Body Small** | `13px` | Regular/SemiBold | `1.4em` | Nhãn form, nhãn bước tiến trình |
| **Caption** | `12px` | Regular (`400`) | `1.4em` | Ghi chú bên lề, thời lượng câu |
| **Badge / Caps**| `11px` / `10px` | Bold / SemiBold | `1.2em` | Badge in hoa (`CHỦ PHÒNG`, `VI`, `HẠNG 1`) |

---

## 3. BO GÓC & KHOẢNG CÁCH (RADIUS & SPACING)

### 3.1. Border Radius
* **Lớn (`18px`):** Áp dụng cho các Thẻ vùng chứa chính (Main Container Cards, Card tạo phòng, Khung bài đọc, Khung xem lại từng câu).
* **Vừa (`12px`):** Áp dụng cho Nút bấm hành động (Buttons), Hộp sao chép mã mời, Ô soạn thảo bản dịch.
* **Nhỏ (`8px`):** Áp dụng cho Ô nhập dữ liệu (Inputs), Tab chọn câu (Câu 1..10), Badge trạng thái.
* **Tròn hoàn toàn (`999px` hoặc `full`):** Áp dụng cho Avatar tròn, Switch toggle bật tắt mật khẩu, Vòng tròn bước 01..04.

### 3.2. Spacing & Container
* Chiều rộng trang tối đa (Max width container): `1440px` căn giữa màn hình.
* Padding nội dung chuẩn: `padding: 0 64px`.
* Chiều cao thanh điều hướng Header: `88px` (Navigation chính) hoặc `64px` (Thanh bước trận đấu).

---

## 4. CHI TIẾT 7 MÀN HÌNH CHÍNH (FRAME SPECIFICATIONS)

### 4.1. Màn hình Auth (`Đăng nhập` #3:5252 & `Đăng ký` #3:5339)
* **Layout:** Chia làm 2 cột đối xứng:
  * Cột trái: Giới thiệu phương pháp luyện dịch song ngữ Việt $\rightarrow$ Anh, minh họa cặp câu thực tế để tạo động lực học tập.
  * Cột phải: Form nhập liệu tối giản với nút "Đăng nhập" hoặc "Tạo tài khoản" xanh đậm.

### 4.2. Màn hình `Danh sách phòng đang mở` (#3:5426)
* Header hiển thị thanh tìm kiếm và nút "Tạo phòng mới".
* Bảng danh sách các phòng công khai: Tên phòng, tên chủ phòng, chủ đề bài dịch, số câu, số người hiện tại (`1/2`), nút "Vào phòng".

### 4.3. Màn hình `Tạo hoặc tham gia phòng` (#3:3824)
* **Thẻ bên trái (Tạo phòng):**
  * Tên phòng (Input text).
  * Bộ chọn số câu dạng lưới các nút tròn/bo góc: `[3]` `[5]` `[8]` `[10]` câu (mặc định chọn 10 câu).
  * Toggle "Bảo vệ phòng": Khi bật sẽ hiện ô nhập mật khẩu 4-6 số.
  * Nút "Tạo phòng & Lấy mã mời" (Full width, xanh dương).
* **Thẻ bên phải (Tham gia phòng):**
  * Ô nhập mã PIN 6 ký tự viết hoa.
  * Ô nhập mật khẩu (nếu phòng yêu cầu).
  * Nút "Vào phòng thi đấu".

### 4.4. Màn hình `Phòng chờ` (#3:3981)
* **Khối trên cùng:** Mã mời to bản `EB2048` kèm nút icon Copy để gửi cho bạn bè. Badge "Riêng tư" (nếu có mật khẩu).
* **Khối danh sách thành viên:**
  * Thẻ người chơi 1 (Chủ phòng): Avatar `MA`, Tên *Minh Anh*, huy hiệu vương miện 👑 `CHỦ PHÒNG`.
  * Thẻ người chơi 2 (Thách đấu): Avatar `HN`, Tên *Hoàng Nam*, badge `Đã sẵn sàng`.
* **Khối điều khiển:**
  * Nút "Bắt đầu trận đấu" (Chủ phòng bấm khi cả 2 đã sẵn sàng).
  * Nút "Rời phòng" ở góc trên.

### 4.5. Màn hình `Thi đấu dịch câu` (#3:4138)
* **Cột trung tâm (Bài dịch & Ngữ cảnh):**
  * Nhãn tiến trình: `Câu 06 / 10 · Đã gửi 5 câu`.
  * Khung đọc toàn bài: Toàn bộ bài văn hiển thị liền mạch để người chơi nắm bắt cốt truyện. Câu hiện tại được làm nổi bật với chữ to 20px, font đậm, nền nhấn nhá.
  * Ô nhập bản dịch: Có placeholder gợi ý tự nhiên, hiển thị hướng dẫn: `"Nhấn Ctrl + Enter để gửi nhanh"`.
  * Nút chuyển câu: `"Gửi & sang câu 7"`.
* **Cột bên phải (Đồng hồ & Lưu ý):**
  * Hộp đồng hồ đếm ngược tròn: `Còn 01:45`.
  * Hộp nhắc nhở tiêu chí chấm AI: *Đúng ý · Ngữ pháp · Từ vựng · Tự nhiên*.

### 4.6. Màn hình `Kết quả và nhận xét AI` (#3:4284)
* **Huy hiệu kết quả:** `Bạn dẫn đầu · +5 điểm ELO` kèm cúp vàng 🏆.
* **Thẻ điểm đối đầu:**
  * Cột 1: *Minh Anh* - 86 điểm (HẠNG 1 - BẠN).
  * Cột 2: *Hoàng Nam* - 81 điểm (HẠNG 2).
* **Biểu đồ tiêu chí:** 4 thanh đo phần trăm:
  * Đúng ý: `36/40`
  * Ngữ pháp: `25/30`
  * Từ vựng: `17/20`
  * Tự nhiên: `8/10`
* **Bộ xem lại chi tiết từng câu (Interactive Review):**
  * 10 nút chọn nhanh từ Câu 1 đến Câu 10.
  * So sánh trực tiếp bản dịch của bạn và bản dịch gợi ý tối ưu từ AI.
  * Highlight khác biệt (Diff): Từ sai được gạch ngang đỏ, từ đúng được in đậm xanh lá.
  * Lời giải thích ngữ pháp thân thiện từ AI.

---

## 5. TƯƠNG TÁC PHÍM TẮT (KEYBOARD SHORTCUTS)

* `Ctrl + Enter` (hoặc `Cmd + Enter` trên macOS): Gửi bản dịch câu hiện tại và tự động chuyển con trỏ sang câu tiếp theo.
* `Esc`: Đóng các modal (Modal xác nhận rời phòng, modal nhập mật khẩu).
