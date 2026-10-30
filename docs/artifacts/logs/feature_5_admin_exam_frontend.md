# Feature 5 — Frontend quản lý đề thi (Admin)

Thuộc plan: `docs/artifacts/room_ai_stats_exam_admin_plan.md`.

## Quyết định đã chốt
- Bảng đề có bộ lọc mức độ, chủ đề (chủ đề của đề đã publish), trạng thái publish, nguồn; mặc định nguồn "Đề gốc + Admin".
- Publish / Unpublish / Xóa có xác nhận (`window.confirm`, giống các tab admin khác). Nút Xóa bị khóa kèm tooltip khi đề đang publish hoặc đã có phòng dùng.
- Form sinh đề AI của admin: chủ đề, mức độ, số câu 3–20; đề lưu dưới dạng bản nháp.

## Thay đổi
- `features/admin/types.ts`: `AdminExamSource`, `AdminExamItem`, `AdminExamListResponse`, `AdminExamSentence`, `AdminExamDetail`.
- `features/admin/adminApi.ts`:
  - `getExams` (gửi `source` dạng `source=a&source=b` qua `paramsSerializer: { indexes: null }`), `getExamDetail`, `updateExamPublish`, `deleteExam`.
  - `generateExam`: các tham số bắt buộc, bỏ mặc định ngầm `sentence_count || 5` và `save_to_db ?? true`.
- `features/admin/examConstants.ts` (mới): nhãn nguồn, tùy chọn bộ lọc nguồn, kích thước trang, giới hạn số câu.
- `AdminExamGenerator.tsx` (mới): form sinh đề AI tách từ tab cũ; ô số câu 3–20; báo "Đã lưu bản nháp" và tải lại bảng sau khi lưu.
- `AdminExamDetailModal.tsx` (mới): bài văn ngữ cảnh, từng câu kèm gợi ý, từ khóa, bản dịch mẫu; badge mức độ, chủ đề, nguồn, trạng thái, số phòng; trạng thái tải / lỗi + thử lại.
- `AdminExamStudioTab.tsx`: viết lại thành "Quản lý & Sáng tác Đề thi" — tìm kiếm, bộ lọc, bảng có phân trang, thao tác Xem / Publish-Unpublish / Xóa, nút mở form sinh đề AI. Lỗi tải danh sách, lỗi tải chủ đề và lỗi thao tác đều hiển thị rõ kèm thử lại.
