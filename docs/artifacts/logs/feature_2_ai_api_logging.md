# Feature 2 — Backend ghi log & thống kê lượt gọi AI

Thuộc plan: `docs/artifacts/room_ai_stats_exam_admin_plan.md`.

## Quyết định đã chốt
- Chỉ thống kê toàn hệ thống: tổng / thành công / thất bại. Không thống kê theo phòng.
- Mỗi HTTP request tới Gemini là 1 lượt, kể cả retry (lỗi mạng, 500/503/504, 429, key không hợp lệ).
- HTTP 200 nhưng nội dung không dùng được (bị chặn, rỗng, JSON sai cấu trúc) tính là thất bại.
- Lỗi khi ghi log: ghi `logger.exception` ra log server và tiếp tục luồng AI (fallback đã được xác nhận).
- Log giữ vĩnh viễn. `days` là cửa sổ trượt tính từ thời điểm hiện tại (1 = 24 giờ qua).

## Thay đổi
**Database**
- Model `AIApiLog` (`app/models/ai_api_log.py`): `id` (uuid7), `action_type`, `status`, `created_at` (index).
- Migration `a7b8c9d0e1f2_create_ai_api_logs_table` (revises `e6f7a8b9c0d1`).

**Backend**
- `app/ai/call_log.py`:
  - `record_ai_call(action_type, status)`: ghi 1 bản ghi bằng session riêng, commit độc lập; lỗi DB (`SQLAlchemyError`, `OSError`) chỉ ghi ra log server.
  - `get_ai_call_stats(db, days)`: đếm tổng / thành công / thất bại trong 1 truy vấn, lọc theo cửa sổ `days` nếu có.
  - Kiểu `AIActionType` (`evaluation` / `exam_generation`), `AICallStatus`, `AIStatsWindowDays` (1 / 7 / 30).
- `GeminiClient.generate_structured`: thêm tham số bắt buộc `action_type`; ghi log cho mỗi HTTP attempt (lỗi mạng, non-200, 200 parse lỗi → `failed`; 200 hợp lệ → `success`).
- `AIExamGeneratorService.generate_exam` truyền `exam_generation`; `AIEvaluationService` (chấm từng câu và chấm cả phòng) truyền `evaluation`.
- `GET /api/v1/admin/ai-stats?days=1|7|30` (chỉ admin) trả `days`, `total_calls`, `success_calls`, `failed_calls`. Schema `AdminAIStatsResponse`.
  - `days` nhận kiểu `int` và được kiểm tra với `AI_STATS_WINDOW_DAYS` (trả 422 nếu sai). Không dùng `Literal` trực tiếp vì Pydantic không ép chuỗi query `"1"` sang số khi so khớp `Literal`.

## Triển khai
- Cần chạy `alembic upgrade head` trước khi deploy.
