# Kế hoạch: Cải tiến Tạo phòng thi, Thống kê API AI & Quản lý Đề thi Admin

Tài liệu chốt thiết kế sau quy trình Grill-Me. Thực hiện tuần tự từng feature (F1 → F5); mỗi feature kết thúc bằng báo cáo Production Readiness và chờ duyệt trước khi sang feature tiếp theo.

---

## 1. Quyết định đã chốt

| # | Chủ đề | Quyết định |
|---|---|---|
| 1 | Nhãn mức độ | Người dùng chỉ thấy "Dễ / Vừa / Khó". Giữ trường `languageLevel` trong code nhưng không hiển thị trên UI. |
| 2 | Mức độ khi tạo phòng | Bắt buộc chọn. Bỏ lựa chọn "Ngẫu nhiên" ở modal Tạo phòng. Bộ lọc ở `RoomListPage` vẫn giữ "Tất cả". |
| 3 | Số câu | Cố định theo mức độ: Dễ = 5, Vừa = 7, Khó = 8. Bỏ ô nhập số câu ở modal Tạo phòng. |
| 4 | Khóa PRO | Ô "Số người chơi" bị khóa (cố định 2) kèm icon vương miện với tài khoản Free. Không bắt sự kiện mở modal nâng cấp. |
| 5 | Sinh đề AI cho Free | Free: 1 lượt/ngày, PRO: 5 lượt/ngày (config). Hết lượt trả 429. |
| 6 | Hiển thị hạn mức AI | Modal Tạo phòng tự gọi `GET /profile/quotas` mỗi lần mở, hiển thị "Còn X/Y lượt hôm nay". Hết lượt thì khóa lựa chọn AI. |
| 7 | Lỗi tải hạn mức | Hiện "Không tải được hạn mức AI" kèm nút "Thử lại", khóa lựa chọn AI cho tới khi tải được. Không dùng fallback ngầm. |
| 8 | Thống kê AI | Chỉ thống kê toàn hệ thống: tổng / thành công / thất bại. Mỗi HTTP request tới Gemini là 1 lượt, kể cả retry. Không thống kê theo phòng. |
| 9 | Lọc thời gian thống kê | Tham số `days` = 1, 7, 30 hoặc bỏ trống (toàn bộ), là cửa sổ trượt tính từ hiện tại. Nhãn UI: "24 giờ qua / 7 ngày / 30 ngày / Tất cả", mặc định 7 ngày. |
| 9a | HTTP 200 nhưng nội dung không dùng được | Tính là thất bại (bị chặn, rỗng, JSON sai cấu trúc). |
| 9b | Lỗi khi ghi log AI | Ghi `logger.exception` ra log server và tiếp tục luồng AI (fallback đã được xác nhận). |
| 10 | Lưu log AI | Giữ vĩnh viễn, không có job dọn dẹp. |
| 11 | Publish đề | Gộp `is_active` vào `is_published`. Có thể unpublish. Phòng cũ vẫn đọc được đề; phòng tạo mới không chọn được đề unpublish. Dữ liệu hiện có đặt `true`. |
| 12 | Xóa đề | Chỉ xóa khi đề đang unpublish **và** chưa phòng nào dùng. Còn lại trả 409 kèm lý do; UI khóa nút Xóa kèm tooltip. |
| 13 | Nguồn đề | Cột `source`: `material` / `admin` / `user`, phân theo người tạo (role). Migrate theo `created_by_id` + role. Bảng admin mặc định ẩn `user`, có bộ lọc "Nguồn". Admin được publish cả đề `user`. |
| 14 | Trạng thái mặc định | Đề `user` (sinh khi tạo phòng hoặc qua `/exams/generate`) và đề `admin` (sinh AI hoặc tạo tay) đều lưu là bản nháp (`is_published = false`). Đề seed `material` publish sẵn. |
| 15 | Sinh đề AI của admin | Admin chọn số câu (3–20), mức độ, chủ đề. |
| 16 | Danh sách chủ đề | Dropdown chủ đề khi tạo phòng và bộ lọc chủ đề admin lấy danh sách chủ đề phân biệt của các đề đã publish. |
| 17 | Ngoài phạm vi | Chế độ học tập (TOEIC/IELTS) sẽ có plan riêng. Các chỗ `.catch(() => {})` khi tải quota trong `App.tsx` xử lý ở feature dọn dẹp riêng. |

---

## 2. Roadmap

### F1 – Tạo phòng (Frontend + Backend)
**Frontend**
- `rooms/constants/difficulty.ts`: nhãn Dễ/Vừa/Khó, giữ `languageLevel`, thêm `sentenceCount` (5/7/8).
- Gỡ hiển thị `languageLevel` ở `CreateRoomModal`, `RoomInfoModal`, `WaitingRoomPage`, `RoomListPage`, `AdminExamStudioTab`.
- `CreateRoomModal.tsx`:
  - Bỏ phần cấu hình nâng cao và ô số câu.
  - Mức độ bắt buộc, chỉ gồm Dễ/Vừa/Khó; hiển thị số câu chỉ đọc theo mức độ.
  - Ô chủ đề AI nằm dưới hàng Chủ đề & Mức độ, mở cho mọi tài khoản.
  - Hiển thị hạn mức AI, trạng thái hết lượt và trạng thái lỗi tải hạn mức.
  - Ô số người chơi khóa với tài khoản Free, không bắt click.
- Tải lại hạn mức ở `App.tsx` sau khi tạo phòng bằng AI thành công.

**Backend**
- `schemas/room.py`: bỏ `sentence_count`; `difficulty` bắt buộc.
- `core/constants.py`: bảng ánh xạ mức độ → số câu.
- `core/config.py`: `ai_exam_gen_free_daily_limit = 1`.
- `RoomService.create_room`: số câu đề AI lấy theo bảng ánh xạ.
- `reserve_ai_exam_quota`: bỏ chặn 403 với Free, áp hạn mức theo hạng.
- `profile/services.py`: `free_limit` của `ai_exam_gen` đọc từ config.

### F2 – Backend ghi log AI
- Bảng `ai_api_logs`: `id`, `action_type` (`evaluation` / `exam_generation`), `status` (`success` / `failed`), `created_at` (index).
- Ghi log trong `GeminiClient.generate_structured` cho mỗi HTTP attempt, bằng session riêng, commit độc lập.
- `GET /v1/admin/ai-stats?days=` trả `total_calls`, `success_calls`, `failed_calls`.

### F3 – Frontend thống kê AI
- Thẻ KPI Tổng / Thành công / Thất bại kèm dropdown "24 giờ qua / 7 ngày / 30 ngày / Tất cả" (mặc định 7 ngày), component `AdminAIUsageStats` đặt trong `AdminOverviewTab` (`AdminKpiCards` không được dùng ở đâu nên không sửa).

### F4 – Backend quản lý đề
- Migration: đổi `is_active` → `is_published` (đặt `true` cho toàn bộ dữ liệu cũ, có index); thêm `source` (CHECK, index) và gán dữ liệu cũ theo `created_by_id` + role.
- Truy vấn tạo phòng, danh sách đề công khai và `get_topics_summary` chỉ lấy đề đã publish. Luồng đọc của phòng đang có, battle, lịch sử dùng quan hệ `room.exam` nên không bị ảnh hưởng.
- Mọi luồng tạo đề ghi `source` theo role người tạo và lưu bản nháp (trừ seed).
- Endpoint:
  - `GET /v1/admin/exams` (phân trang, `search`, `difficulty`, `topic`, `is_published`, `source` nhiều giá trị) kèm `room_count`.
  - `GET /v1/admin/exams/{id}` (kèm bản dịch mẫu).
  - `PATCH /v1/admin/exams/{id}` body `{"is_published": bool}`.
  - `DELETE /v1/admin/exams/{id}`; 409 kèm lý do khi đề đang publish hoặc đã có phòng dùng.
  - Danh sách chủ đề dùng lại `GET /exams/topics` (chỉ chủ đề của đề đã publish).

### F5 – Frontend quản lý đề
- `AdminExamStudioTab`: tìm kiếm; lọc mức độ, chủ đề, publish, nguồn; bảng có phân trang; Publish/Unpublish; Xóa (khóa kèm tooltip khi không đủ điều kiện); form sinh đề AI (số câu, mức độ, chủ đề).
- `AdminExamDetailModal`: bài văn, câu hỏi, gợi ý, từ khóa, bản dịch mẫu.

---

## 3. Kiểm tra
- Agent chỉ chạy `npm run build` / lint và kiểm tra import backend (conda env `py311`). Không viết hay chạy test tự động trừ khi được yêu cầu (AGENTS.md mục 6).
- Người dùng tự kiểm tra chức năng trên trình duyệt và báo lại kết quả sau mỗi feature.
