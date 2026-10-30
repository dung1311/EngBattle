# Feature 1 — Cải tiến Tạo phòng thi, số câu theo mức độ & hạn mức AI theo hạng

Thuộc plan: `docs/artifacts/room_ai_stats_exam_admin_plan.md`.

## Quyết định đã chốt
- Mức độ bắt buộc khi tạo phòng, chỉ gồm Dễ / Vừa / Khó. Số câu cố định: easy = 5, medium = 7, hard = 8.
- `languageLevel` giữ trong code nhưng không hiển thị trên UI.
- Ô "Số người chơi" khóa (cố định 2) kèm icon vương miện với tài khoản Free, không bắt sự kiện nâng cấp PRO.
- Đề AI do người dùng sinh vẫn vào kho đề như hiện tại; admin quyết định publish hay không ở F4/F5.
- Free được tạo đề bằng AI 1 lượt/ngày, PRO 5 lượt/ngày. Modal tạo phòng hiển thị số lượt còn lại; lỗi tải hạn mức thì báo lỗi + "Thử lại" và khóa lựa chọn AI.

## Thay đổi
**Backend**
- `app/core/constants.py`: thêm `EXAM_DIFFICULTY_SENTENCE_COUNTS`.
- `app/core/config.py`: thêm `ai_exam_gen_free_daily_limit = 1`.
- `app/schemas/room.py`: `CreateRoomRequest.difficulty` bắt buộc (thiếu, rỗng, `None` hoặc sai giá trị đều trả 422); bỏ `sentence_count`.
- `RoomService.create_room`: đề AI dùng `payload.difficulty` và số câu từ `EXAM_DIFFICULTY_SENTENCE_COUNTS`; bỏ mặc định ngầm `"medium"` / `5`.
- `reserve_ai_exam_quota`: bỏ chặn 403 với Free; hạn mức lấy theo hạng tài khoản; thông báo 429 dùng đúng hạn mức.
- `ProfileService`: `free_limit` của `ai_exam_gen` đọc từ config.
- `POST /api/exams/generate`: bỏ tham số `sentence_count`; `difficulty` bắt buộc; số câu suy ra từ `EXAM_DIFFICULTY_SENTENCE_COUNTS`; docstring cập nhật theo hạn mức theo hạng.

**Frontend**
- `rooms/constants/difficulty.ts`: nhãn Dễ/Vừa/Khó, thêm `sentenceCount`.
- Gỡ hiển thị `languageLevel` ở `CreateRoomModal`, `RoomInfoModal`, `WaitingRoomPage`, `RoomListPage`, `AdminExamStudioTab`.
- `CreateRoomModal`: bỏ phần "Cấu hình thêm" và ô số câu; mức độ bắt buộc kèm số câu chỉ đọc; ô chủ đề AI dưới hàng Chủ đề & Mức độ; hàng Thời gian + Số người chơi; hiển thị hạn mức AI.
- `CreateRoomPayload`: bỏ `sentence_count`, `difficulty` bắt buộc.
- `App.tsx` / `RoomListPage`: callback `onQuotasChanged` tải lại hạn mức ở header sau khi tạo phòng AI thành công.
