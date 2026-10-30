# Feature 4 — Backend quản lý đề thi (Admin)

Thuộc plan: `docs/artifacts/room_ai_stats_exam_admin_plan.md`.

## Quyết định đã chốt
- Gộp `is_active` vào `is_published`; có thể unpublish. Phòng cũ vẫn đọc được đề; phòng mới chỉ dùng đề đã publish.
- `source` gồm `material` / `admin` / `user`, phân theo role người tạo. Admin được publish cả đề `user`.
- Đề `admin` và `user` tạo mới đều là bản nháp; đề seed `material` publish sẵn. Dữ liệu cũ đặt `is_published = true`.
- Xóa đề: chỉ khi đề đang unpublish và chưa phòng nào dùng; còn lại trả 409 kèm lý do.
- Dropdown chủ đề (tạo phòng và bộ lọc admin) chỉ gồm chủ đề của đề đã publish.

## Thay đổi
**Database**
- Migration `b8c9d0e1f2a3_exam_publish_and_source` (revises `a7b8c9d0e1f2`): rename `is_active` → `is_published` + `UPDATE ... = TRUE` + index; thêm `source` (gán theo `created_by_id` NULL → material, role admin → admin, còn lại → user), NOT NULL, CHECK `ck_exam_source`, index.
- Model `Exam`: `is_published` (default `False`, index), `source` (index), CHECK `ck_exam_source`.

**Backend**
- `core/constants.py`: `EXAM_SOURCE_MATERIAL`, `EXAM_SOURCE_ADMIN`, `EXAM_SOURCE_USER`, `EXAM_SOURCES`.
- `ExamService`:
  - `get_exam_by_id` thay bằng `get_exam_with_sentences(db, exam_id, published_only)`.
  - `get_exams`, `get_random_exam`, `get_topics_summary` lọc `is_published`. `get_topics_summary` chỉ trả chủ đề có đề đã publish.
  - Hàm admin: `list_admin_exams` (đếm `room_count` bằng subquery `GROUP BY`), `count_exam_rooms`, `get_exam_for_update` (khóa dòng), `set_exam_published`, `delete_exam` (xóa bằng câu `DELETE`, câu hỏi bị xóa theo FK `ON DELETE CASCADE`).
  - `exam_source_for_creator(user)`: `admin` nếu role admin, ngược lại `user`.
- `AIExamGeneratorService.save_exam_to_db`: thêm tham số bắt buộc `source`, luôn lưu bản nháp.
- Các luồng tạo đề truyền `source`: tạo phòng AI, `POST /exams/generate`, `POST /exams` (admin tạo tay), `POST /v1/admin/exams/generate`, `scripts/seed_materials.py` (`material`, publish sẵn).
- `RoomService.create_room` với `exam_id` và `GET /exams/{id}` chỉ chấp nhận đề đã publish.
- `ExamSummary`: `is_active` → `is_published`, thêm `source`.
- Endpoint admin mới: `GET /v1/admin/exams`, `GET /v1/admin/exams/{id}`, `PATCH /v1/admin/exams/{id}`, `DELETE /v1/admin/exams/{id}`. Schema `AdminExamItem`, `AdminExamListResponse`, `AdminExamDetailResponse`, `UpdateExamPublishPayload`.

## Triển khai
- Cần chạy `alembic upgrade head` trước khi deploy.
