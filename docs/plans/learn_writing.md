# Plan — Learn Writing (IELTS Academic + TOEIC)

Danh sách tính năng: `docs/features/learn_writing.md`. Log triển khai: `docs/logs/learn_writing.md`.

## 1. Quyết định đã chốt

| # | Chủ đề | Quyết định |
|---|---|---|
| 1 | IELTS | Chỉ Academic; Task 1 luôn có ảnh biểu đồ |
| 2 | Nội dung | Ngân hàng câu hỏi (prompt bank) + admin ghép thành đề thi thử |
| 3 | Gợi ý khi luyện tập | Gợi ý soạn sẵn lưu DB + nút "Xin gợi ý" gọi AI, giới hạn số lần mỗi câu |
| 4 | Lưu bài | Không autosave; user bấm Ctrl+S |
| 5 | Hết giờ | Chỉ frontend tự nộp; tab đã đóng thì bài `expired`, không chấm, không cần cron mới |
| 6 | Free/Pro | Quota theo ngày qua `check_daily_quota`, số liệu trong config |
| 7 | Hiển thị điểm | Một con số. TOEIC: AI chấm điểm thô, server tra bảng quy đổi 0–200 lưu trong system settings |
| 8 | Tạo câu hỏi | Admin nhập tay + AI sinh gợi ý/bài mẫu để admin duyệt |
| 9 | Feedback | Nhận xét từng tiêu chí, sửa lỗi từng câu, bài viết lại, bài mẫu |
| 10 | Sửa/xóa đề | Snapshot đề vào attempt + xóa mềm |
| 11 | Upload ảnh | Frontend upload thẳng lên Cloudinary bằng chữ ký do backend cấp (`cloudinary.utils.api_sign_request`); backend chỉ kiểm tra `image_url` thuộc đúng cloud/folder |
| 12 | Ràng buộc upload | Chữ ký khóa folder `<CLOUDINARY_FOLDER>/writing` + `allowed_formats=jpg,png,webp`; dung lượng tối đa kiểm tra ở frontend (giá trị trong config) |
| 13 | Ảnh cũ | Giữ nguyên trên Cloudinary, không xóa (cần cho snapshot lịch sử) |
| 14 | Topic | Bảng `writing_topics` do admin quản lý, mỗi topic thuộc một `exam_type`; không xóa được topic đang có câu hỏi dùng (409) |
| 15 | Publish câu hỏi | Lưu nháp được khi thiếu; publish chỉ khi đủ đề bài, ảnh (nếu dạng cần ảnh), 2 từ bắt buộc (TOEIC Q1–5), gợi ý soạn sẵn và bài mẫu |
| 16 | Thời lượng đề | Cố định theo kỳ thi trong config (IELTS 60 phút, TOEIC 60 phút); bảng `writing_tests` không có cột thời lượng |
| 17 | Câu trong đề | Chỉ ghép câu đã publish; không unpublish/xóa được câu đang nằm trong đề đã publish; xóa mềm câu thì tự gỡ khỏi đề nháp |
| 18 | Sửa đề đã publish | Chỉ sửa tiêu đề; đổi câu phải unpublish trước |
| 19 | Dùng lại câu | Một câu được nằm trong nhiều đề (UI cảnh báo "đang dùng trong N đề"); trong một đề không trùng câu |
| 20 | Giao diện ghép đề | Khung slot cố định theo format; lưu nháp khi còn slot trống, publish khi đủ slot; chỉ xóa mềm đề chưa publish |
| 21 | Gợi ý theo band | Mỗi câu hỏi có bộ gợi ý + bài mẫu riêng cho từng mức band mục tiêu (bảng `writing_prompt_guides`); bỏ `difficulty`, `static_hints`, `sample_answer` khỏi `writing_prompts` |
| 22 | Các mức band | 3 mức trong config: IELTS 5.5 / 6.5 / 7.5, TOEIC 140 / 170 / 200 |
| 23 | Publish câu hỏi (thay #15) | Đủ ảnh/từ bắt buộc theo dạng câu + ít nhất 1 mức hoàn chỉnh (dàn ý, từ vựng, cấu trúc, bài mẫu); người học chỉ chọn được mức hoàn chỉnh |
| 24 | AI sinh gợi ý | Song ngữ (gợi ý tiếng Việt + ví dụ tiếng Anh, bài mẫu tiếng Anh theo đúng band); nút theo từng mức, kết quả xem trước rồi admin bấm "Áp dụng"; không tự lưu DB |
| 25 | Dữ liệu cũ | Migration bỏ cột cũ, chuyển mọi câu hỏi và đề thi thử về nháp |
| 26 | Band trong thi thử | Thi thử không chọn band; band là kết quả chấm. Câu hỏi không gắn band/độ khó |
| 27 | Nguồn gợi ý (thay #23) | AI sinh gợi ý theo band khi người học cần rồi lưu cache vào `writing_prompt_guides`; admin vẫn sửa/sinh trước được. Publish câu hỏi không còn yêu cầu band nào hoàn chỉnh. Band dở dang của admin bị bản AI ghi đè khi người học yêu cầu |
| 28 | Band khi luyện tập | Chọn khi bắt đầu, lưu vào attempt, đổi được giữa chừng; lúc làm bài chỉ hiện dàn ý/từ vựng/cấu trúc, bài mẫu hiện sau khi nộp |
| 29 | Quota | Luyện tập trừ khi nộp (Free 2 / Pro 20), thi thử trừ khi bắt đầu (Free 1 / Pro 5), số trong config; sinh gợi ý cho người học không tính quota (rate limit) |
| 30 | Bài đang làm | Mỗi câu ≤ 1 bài luyện tập in_progress, mỗi tài khoản ≤ 1 bài thi thử in_progress; bắt đầu lại → tiếp tục bài cũ; có "Bỏ bài này" (không hoàn lượt) |
| 31 | Thi thử (xác nhận lại #3) | Chỉ đề trọn bộ F2; câu lẻ chỉ dùng cho học tập |
| 32 | Lưu nháp (thay #4) | Mọi tài khoản tự lưu localStorage; Pro thêm Ctrl+S lưu server; Free gọi API lưu nháp nhận 403 |
| 33 | Giao diện người học | Theo mockup: màn chính (chọn kỳ thi, dạng câu, đề xuất + đổi đề + kho đề, thi thử, tiếp tục học), màn làm bài 2 cột (band + gợi ý thu gọn trong cột đề), gộp "Lịch sử học tập" và "Tất cả bài viết" thành 1 trang, bỏ "phút hoạt động" |
| 34 | Thời gian/số từ theo dạng | Config: IELTS Task 1 20'/150 từ, Task 2 40'/250 từ; TOEIC Q6–7 10', Q8 30'/300 từ (ETS); Q1–5 8' (nguồn thứ ba, chưa xác minh từ ETS) |

## 2. Mô hình dữ liệu

### `writing_topics` — chủ đề do admin quản lý
| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | UUID (uuid7) | PK |
| `exam_type` | String | `ielts` / `toeic` (CheckConstraint) |
| `slug` | String | Unique `(exam_type, slug)` |
| `name` | String | Tên hiển thị |
| `created_at`, `updated_at` | | `TimestampMixin` |

### `writing_prompts` — ngân hàng câu hỏi
| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | UUID (uuid7) | PK |
| `exam_type` | String | `ielts` / `toeic` (CheckConstraint) |
| `task_type` | String | `ielts_task1`, `ielts_task2`, `toeic_picture_sentence`, `toeic_email`, `toeic_opinion`; phải khớp `exam_type` |
| `topic_id` | UUID FK `writing_topics` | `RESTRICT`; topic phải cùng `exam_type` |
| `title`, `difficulty` | String | `difficulty` dùng lại `easy/medium/hard` |
| `prompt_text` | Text | Đề bài (với `toeic_email` là nội dung email cần trả lời) |
| `image_url` | String, nullable | Bắt buộc khi publish với `ielts_task1`, `toeic_picture_sentence`; phải rỗng với các dạng khác |
| `required_words` | JSONB, nullable | Chỉ dùng cho `toeic_picture_sentence`, đúng 2 từ/cụm |
| `static_hints` | JSONB, nullable | `{outline, vocabulary, structures}`; bắt buộc khi publish |
| `sample_answer` | Text, nullable | Bài mẫu đã duyệt; bắt buộc khi publish |

Số từ tối thiểu và thời gian khuyến nghị theo `task_type` lấy từ constants, không lưu theo từng câu hỏi.
| `is_published` | Boolean | |
| `deleted_at` | DateTime, nullable | Xóa mềm |
| `created_by_id` | UUID FK users | `SET NULL` |
| `created_at`, `updated_at` | | `TimestampMixin` |

### `writing_tests` — đề thi thử
`id`, `exam_type`, `title`, `is_published`, `deleted_at`, `created_by_id`, timestamps. Thời lượng lấy từ config theo `exam_type`.

### `writing_test_items`
`id`, `test_id` (FK CASCADE), `prompt_id` (FK RESTRICT), `order_index` (≥1). Unique `(test_id, order_index)` và `(test_id, prompt_id)`.
Kiểm tra cấu trúc khi publish:
- IELTS: `[ielts_task1, ielts_task2]`.
- TOEIC: 5 × `toeic_picture_sentence`, 2 × `toeic_email`, 1 × `toeic_opinion`, đúng thứ tự.

### `writing_attempts`
| Cột | Ghi chú |
|---|---|
| `id`, `user_id` | |
| `mode` | `practice` / `mock` |
| `exam_type` | |
| `test_id` / `prompt_id` | Một trong hai, theo `mode` |
| `status` | `in_progress` / `grading` / `graded` / `failed` / `expired` |
| `started_at`, `deadline_at` (mock), `submitted_at` | |
| `overall_score` | Numeric, nullable |
| `evaluation_attempts`, `evaluation_error` | Dùng cho retry giống battle |

### `writing_answers`
`id`, `attempt_id`, `order_index`, `prompt_snapshot` (JSONB), `content`, `word_count` (server tự đếm), `saved_at`, `hint_count`, `ai_result` (JSONB: tiêu chí, lỗi sửa, bài viết lại), `item_score`.

### System settings
`toeic_writing_conversion_table`: bảng tổng điểm thô → điểm 0–200.

### Phạm vi migration theo feature
- F1: `writing_topics`, `writing_prompts`.
- F2: `writing_tests`, `writing_test_items`.
- F4: `writing_attempts`, `writing_answers`.

## 3. API Admin — `/admin/writing` (`require_admin`)

| Method | Endpoint | Chức năng |
|---|---|---|
| POST | `/images/signature` | Cấp chữ ký upload Cloudinary `{cloud_name, api_key, timestamp, signature, folder}`; frontend tự upload |
| GET | `/topics` | Danh sách topic, lọc `exam_type`, kèm số câu hỏi |
| POST | `/topics` | Tạo topic |
| PUT | `/topics/{id}` | Sửa tên/slug |
| DELETE | `/topics/{id}` | Xóa; 409 nếu còn câu hỏi dùng |
| GET | `/prompts` | Lọc `exam_type`, `task_type`, `topic_id`, `difficulty`, `published`, phân trang |
| POST | `/prompts` | Tạo câu hỏi |
| GET | `/prompts/{id}` | Chi tiết |
| PUT | `/prompts/{id}` | Sửa |
| DELETE | `/prompts/{id}` | Xóa mềm; 409 nếu nằm trong đề đã publish |
| PATCH | `/prompts/{id}/publish` | Bật/tắt publish |
| POST | `/prompts/ai-hints` | AI sinh gợi ý + bài mẫu từ đề + ảnh; không lưu DB |
| GET | `/tests` | Danh sách đề |
| POST | `/tests` | Tạo đề kèm danh sách `prompt_id` |
| GET | `/tests/{id}` | Chi tiết |
| PUT | `/tests/{id}` | Sửa (kể cả items) |
| DELETE | `/tests/{id}` | Xóa mềm |
| PATCH | `/tests/{id}/publish` | Publish (kiểm tra cấu trúc) |
| GET | `/settings/toeic-conversion` | Xem bảng quy đổi |
| PUT | `/settings/toeic-conversion` | Cập nhật bảng quy đổi |
| GET | `/attempts` | Theo dõi bài làm, lọc theo status |
| POST | `/attempts/{id}/retry-eval` | Chấm lại bài `failed` |

## 4. API người học

Mỗi router chỉ nhận đúng chế độ của mình. Gọi sai chế độ trả 404. Code dùng chung nằm ở `app/api/writing/attempt_services.py` và `attempt_responses.py`.

### 4.1 Luyện tập — `/learn-writing` (`app/api/learn_writing/`)
| Method | Path | Mô tả |
|---|---|---|
| GET | `/meta` | Band mục tiêu, thời gian khuyến nghị và số từ tối thiểu theo dạng câu |
| GET | `/topics` | Chủ đề có câu đã publish |
| GET | `/prompts/suggestion` | Gợi ý một câu chưa làm |
| GET | `/prompts` | Kho đề (lọc dạng câu, chủ đề, tiêu đề) |
| POST | `/attempts` | `{prompt_id, target_level}`; tiếp tục bài đang làm của câu đó nếu có |
| GET | `/attempts/continue` | Bài luyện tập gần đây |
| GET | `/attempts` | Lịch sử luyện tập (lọc kỳ thi, trạng thái, khoảng ngày, tiêu đề) |
| GET | `/attempts/{id}` | Chi tiết bài luyện tập |
| PATCH | `/attempts/{id}/target-level` | Đổi band mục tiêu |
| GET | `/attempts/{id}/guide` | Gợi ý theo band (AI + cache) |
| PUT | `/attempts/{id}/answers/{order}` | Lưu nháp lên server (Pro) |
| POST | `/attempts/{id}/answers/{order}/feedback` | Xin nhận xét bản nháp |
| POST | `/attempts/{id}/submit` | Nộp bài, trừ quota luyện tập, đưa vào hàng chấm |
| POST | `/attempts/{id}/regrade` | Chấm lại bài lỗi |
| POST | `/attempts/{id}/abandon` | Bỏ bài |

### 4.2 Thi thử — `/mock-writing` (`app/api/mock_writing/`)
| Method | Path | Mô tả |
|---|---|---|
| GET | `/meta` | Thời gian làm bài theo kỳ thi và thời gian ân hạn khi nộp |
| GET | `/tests` | Đề đã publish, kèm số lần đã nộp và điểm cao nhất của người học |
| POST | `/attempts` | `{test_id}`; trừ quota thi thử; tiếp tục nếu đang thi đúng đề đó |
| GET | `/attempts/active` | Bài thi đang làm dở, hoặc `null` |
| GET | `/attempts` | Lịch sử thi thử (lọc kỳ thi, phân trang) |
| GET | `/attempts/{id}` | Chi tiết bài thi, kèm `server_now` để đồng bộ đồng hồ |
| PUT | `/attempts/{id}/answers/{order}` | Lưu nháp lên server (Pro) |
| POST | `/attempts/{id}/submit` | Nộp bài, đưa vào hàng chấm |
| POST | `/attempts/{id}/regrade` | Chấm lại bài lỗi |
| POST | `/attempts/{id}/abandon` | Bỏ bài, không hoàn lượt |

## 5. Luồng chấm điểm
1. Submit → `status = grading` → enqueue job ARQ (dùng lại cơ chế retry/lock của battle).
2. Mỗi câu trả lời = 1 lần gọi Gemini, system prompt chứa rubric theo `task_type`. Ảnh gửi dạng `inline_data` base64 (server tải ảnh từ Cloudinary).
3. Server tính điểm:
   - IELTS: band mỗi task từ 4 tiêu chí; band tổng = (Task 1 + 2 × Task 2) / 3, làm tròn 0.5.
   - TOEIC: cộng điểm thô → tra bảng quy đổi.
4. Thành công → `graded`; vượt số lần retry → `failed` kèm `evaluation_error`.

## 6. Cấu hình (không hardcode)
- Quota Free/Pro: lượt chấm luyện tập/ngày, lượt thi thử/ngày, số lần "Xin gợi ý"/câu.
- Grace period khi nộp/lưu sau deadline (mặc định đề xuất 30 giây).
- Thời lượng mặc định đề thi thử (IELTS 60 phút, TOEIC 60 phút).
- Số từ tối thiểu IELTS (150/250).

## 7. Kết quả kiểm chứng (cập nhật khi làm F5)
- TOEIC: thang từng câu 0–3 / 0–4 / 0–5, tiêu chí và thời gian xác nhận từ ETS Score User Guide, Examinee Handbook và Sample Tests 2025. ETS không công bố bảng quy đổi 0–200 → dùng luật theo mô tả mức ETS (config `writing_toeic_level_rules`).
- IELTS: tiêu chí và trọng số Task 2 > Task 1 xác nhận từ IELTS.org; quy tắc làm tròn band Writing không có trong tài liệu chính thức → (T1 + 2×T2)/3 làm tròn 0.5 gần nhất, ghi "AI ước tính".
- Gemini `generateContent` (Legacy) vẫn dùng được; ảnh gửi `inline_data`.

## 8. Lộ trình (mỗi lần một feature, có Production Readiness Report)

| Feature | Nội dung | Trạng thái |
|---|---|---|
| F1 | Model + migration (`writing_topics`, `writing_prompts`) + API admin topic + ngân hàng câu hỏi + chữ ký upload ảnh | Hoàn thành code, chờ kiểm thử |
| F2 | API admin ghép đề thi thử + publish + kiểm tra cấu trúc + giao diện admin | Hoàn thành code, chờ kiểm thử |
| F3 | Gợi ý & bài mẫu theo band + AI sinh gợi ý cho admin | Hoàn thành code, chờ kiểm thử |
| F4 | Người học: API + giao diện (duyệt đề, bắt đầu, lưu nháp, nộp, deadline/expired, quota, lịch sử) — chưa chấm | Hoàn thành code, chờ kiểm thử |
| F5 | Chấm điểm: rubric IELTS/TOEIC, worker ARQ, tính điểm, quy đổi TOEIC theo mức ETS, giao diện kết quả | Hoàn thành code, chờ kiểm thử |
| F6 | Nút "Xin gợi ý" khi luyện tập (gợi ý bước tiếp theo, giới hạn theo bài) | Hoàn thành code, chờ kiểm thử |
| F7 | Admin theo dõi bài làm + chấm lại (API + giao diện), xem luật quy đổi TOEIC | Hoàn thành code, chờ kiểm thử |
| F8 | Tách Học Writing và Thi thử Writing thành 2 feature riêng (backend `learn_writing` / `mock_writing`, frontend `learn-writing` / `mock-writing` / `writing-shared`); trang Thi thử Writing có lượt còn lại, bài đang thi dở, điểm cao nhất theo đề, lịch sử | Hoàn thành code, chờ kiểm thử |
| F9 | Hộp xác nhận tự viết thay `window.confirm`/`alert` toàn ứng dụng (`ConfirmDialogProvider` + `useConfirmDialog`) | Hoàn thành code, chờ kiểm thử |
| F10 | Dropdown chung toàn ứng dụng theo style chọn chủ đề khi tạo phòng, thay mọi `<select>` và 2 dropdown Độ khó, Thời gian | Hoàn thành code, chờ kiểm thử |
| FE | Frontend theo từng feature | Chưa làm |

## 9. Nguồn tham khảo
- ETS — TOEIC Speaking & Writing: https://www.ets.org/toeic/about/speaking-writing.html
- IDP — IELTS Writing band descriptors: https://ielts.idp.com/vietnam/about/news-and-articles/article-ielts-writing-band-descriptors/en-gb
- IELTS Writing Task 1/Task 2 weighting: https://resources.cathoven.com/ielts-writing-task-2/band-score-weighting
- Gemini API — Image understanding: https://ai.google.dev/gemini-api/docs/generate-content/image-understanding
- Gemini API — File input methods: https://ai.google.dev/gemini-api/docs/generate-content/file-input-methods
- Cloudinary — Client-side uploading (signed): https://cloudinary.com/documentation/client_side_uploading#cors_origins_and_signing_for_direct_browser_uploads
- Cloudinary — Upload API reference: https://cloudinary.com/documentation/image_upload_api_reference
