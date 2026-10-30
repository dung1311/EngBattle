# Feature M — Chuẩn hoá độ khó easy / medium / hard

## Quyết định đã chốt
- Độ khó chỉ còn 3 giá trị: `easy`, `medium`, `hard`. Mỗi mức tương ứng một khung trình độ theo bảng quy đổi CEFR của ETS cho TOEIC Writing:
  - easy = B1 / IELTS 5.0 - 5.5 / TOEIC Writing 120 - 150
  - medium = B2 / IELTS 6.0 - 6.5 / TOEIC Writing 160 - 170
  - hard = C1 / IELTS 7.0 - 7.5+ / TOEIC Writing 180 - 200
- Bỏ cột `exams.target_band` (sau này dùng cho chế độ học tập).

## Thay đổi
**Backend**
- `app/core/constants.py`: thêm `EXAM_DIFFICULTIES`, `EXAM_DIFFICULTY_PATTERN`, `EXAM_DIFFICULTY_LANGUAGE_LEVELS`. Đây là nguồn dữ liệu duy nhất cho độ khó.
- `app/ai/config.py`: bỏ `AI_EXAM_DIFFICULTY_PATTERN` (thang CEFR A2–C2).
- `/exams/generate` và `/admin/exams/generate`: chỉ nhận easy/medium/hard, mặc định `medium`. Response của admin có thêm trường `difficulty`.
- `AIExamGeneratorService.generate_exam(topic, difficulty, ...)`:
  - Tự lấy khung trình độ từ bảng hằng số, không còn tham số `language_level` truyền từ ngoài vào.
  - `save_exam_to_db(..., difficulty)` lưu đúng mức người dùng chọn, không lấy mức do AI trả về.
- `ExamGenerationAIResponse` và ví dụ JSON trong prompt: bỏ trường `difficulty`. Prompt dùng "Trình độ ngôn ngữ mục tiêu".
- `RoomService.create_room`:
  - Bỏ `lang_level_map` và giá trị mặc định ngầm của `.get()`.
  - Nhánh lấy đề có sẵn không còn lọc theo `sentence_count`. Đây chính là lỗi 404 khi chọn medium/hard.
- `CreateRoomRequest` dùng chung `EXAM_DIFFICULTIES`. `CreateExamRequest` dùng `EXAM_DIFFICULTY_PATTERN`.
- `Exam` model:
  - Thêm `ck_exam_difficulty_level` (CHECK difficulty IN easy/medium/hard).
  - Bỏ `target_band` khỏi model, schema và `create_exam`.
- `scripts/seed_materials.py`: bỏ `target_band`. `difficulty` bắt buộc phải có trong file JSON.
- Migration `e6f7a8b9c0d1_normalize_exam_difficulty`:
  - Upgrade: đổi A1/A2/B1 → easy, B2 → medium, C1/C2 → hard; thêm CHECK; drop `target_band`.
  - Downgrade: thêm lại `target_band` (giá trị suy ra từ difficulty) và drop CHECK.
- `tests/test_feature_4_room_difficulty_integration.py`: chỉ chỉnh cho chạy được (bỏ `target_band` và `target_sentences`).

**Materials**
- 10 file JSON: bỏ `target_band` ở cả 30 đề. Đã kiểm tra `sentence_count` khớp số câu, `order_index` liên tục từ 1.
- `index.json`: đổi `band_distribution` thành `difficulty_distribution`, kèm `language_level` cho từng mức.
- `README.md`: bảng phân bố dùng khung CEFR/IELTS/TOEIC; nhãn (B5/B6.5/B7.5) đổi thành (Dễ/Vừa/Khó); ví dụ schema bỏ `target_band`. Giữ nguyên slug `*-band5` vì đó là khoá idempotent của seed.

**Frontend**
- `rooms/constants/difficulty.ts`: thêm `languageLevel` và `EXAM_DIFFICULTY_OPTIONS`.
- `CreateRoomModal`: dropdown hiển thị khung trình độ dưới mỗi mức.
- `WaitingRoomPage`: phần thông tin đề hiển thị khung trình độ. Tooltip badge ở các trang phòng có thêm khung trình độ.
- `RoomListPage`: bỏ lọc trùng phía client; bật trạng thái loading khi đổi bộ lọc.
- `AdminExamStudioTab`: dropdown dùng easy/medium/hard (bỏ A2–C2). `adminApi` bỏ mặc định `"B2"`. Type `GenerateExamResponse.difficulty` chuyển ra ngoài `data`.
- `BattleHistoryPage`: hiển thị nhãn tiếng Việt thay cho giá trị thô.

## Kiểm chứng
- `alembic upgrade head`, downgrade -1, upgrade lại: OK. DB dev: easy 10 / medium 14 / hard 10 (4 đề B2 → medium); cột `target_band` đã bị xoá.
- Lấy đề cho phòng thường (15 lần mỗi mức):
  - '' → cả easy, medium, hard
  - easy → easy (5 câu)
  - medium → medium (3, 7, 10, 16 câu)
  - hard → hard (8 câu)
  - Trước khi sửa, medium và hard đều trả 404.
- CHECK constraint chặn được `UPDATE difficulty='B2'`.
- Gọi Gemini thật với `difficulty="hard"`: trả 3 câu; response không còn trường `difficulty`.
- `seed_materials.py` chạy lại không lỗi (bỏ qua 30 đề đã có).
- 65 unittest pass. `tsc -b` pass. eslint pass trên các file đã sửa. Không có import thừa.

## Production Readiness
1. **Kỹ thuật**: một nguồn dữ liệu duy nhất cho độ khó; DB CHECK constraint; migration chuyển dữ liệu có downgrade.
2. **Chuẩn**: không còn giá trị mặc định ngầm. Mức độ do người dùng chọn là dữ liệu chuẩn, không tin theo output của AI.
3. **Dead code**: đã xoá `AI_EXAM_DIFFICULTY_PATTERN`, `lang_level_map`, `DIFFICULTY_LEVELS` (admin), `ALLOWED_DIFFICULTIES`, đoạn lọc client trùng lặp.
4. **Regression**: chạy đủ 65 test. Admin generate đổi shape response (`difficulty` chuyển lên cấp ngoài), frontend đã cập nhật theo.
5. **Hardcode**: bảng khung trình độ có ở 2 nơi, `app/core/constants.py` và `frontend/.../difficulty.ts`. Đây là trùng lặp có chủ đích giữa backend và frontend.
6. **Verdict**: sẵn sàng. Trước khi deploy phải chạy migration `e6f7a8b9c0d1` (sau `d5e6f7a8b9c0`).

## Còn lại (chưa sửa)
- `getDifficultyMeta` vẫn có nhánh hiển thị giá trị thô khi gặp độ khó lạ. Nhờ CHECK constraint, nhánh này không còn chạy được.
- `seed_materials.py` vẫn dùng `s.get("order_index", 1)` (giá trị mặc định cũ, ngoài phạm vi lần này).
