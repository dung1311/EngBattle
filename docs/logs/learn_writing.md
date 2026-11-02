# Log — Learn Writing

Plan: `docs/plans/learn_writing.md`. Danh sách tính năng: `docs/features/learn_writing.md`.

Mỗi feature ghi một mục theo mẫu dưới đây sau khi hoàn thành và có Production Readiness Report.

---

## 2026-11-02 — Lập plan

- Phỏng vấn và chốt 10 quyết định nghiệp vụ (xem mục 1 của plan).
- Tra cứu format IELTS Writing (Academic) và TOEIC Writing; cách gửi ảnh vào Gemini.
- Tạo `docs/features/learn_writing.md`, `docs/plans/learn_writing.md`, `docs/logs/learn_writing.md`.
- Chưa có thay đổi code.

---

## F1 — Model + migration + API admin topic + ngân hàng câu hỏi + chữ ký upload ảnh
Trạng thái: Hoàn thành code, chờ user kiểm thử (2026-11-02)

### Quyết định đã chốt
- Frontend upload ảnh thẳng lên Cloudinary bằng chữ ký do backend cấp; chữ ký khóa `folder` = `<CLOUDINARY_FOLDER>/writing` và `allowed_formats` = `jpg,png,webp`.
- Ảnh cũ giữ nguyên trên Cloudinary.
- Topic do admin quản lý trong bảng `writing_topics`, mỗi topic thuộc một `exam_type`.
- Publish câu hỏi chỉ khi đủ: ảnh (nếu dạng cần ảnh), 2 từ bắt buộc (TOEIC Q1–5), gợi ý soạn sẵn đủ 3 nhóm, bài mẫu.
- `exam_type` và `task_type` không sửa được sau khi tạo câu hỏi.

### Thay đổi
**Backend**
- `app/core/constants.py`: hằng số `WRITING_*` (kỳ thi, dạng câu theo kỳ thi, dạng cần ảnh, dạng cần từ bắt buộc, số từ bắt buộc, pattern slug).
- `app/core/config.py`: `cloudinary_upload_api_base_url`, `cloudinary_delivery_base_url`, `writing_image_subfolder`, `writing_image_allowed_formats`, `writing_image_max_bytes`.
- `app/models/writing.py`: `WritingTopic`, `WritingPrompt` (xóa mềm qua `deleted_at`); đăng ký trong `app/models/__init__.py`.
- `migrations/versions/c9d0e1f2a3b4_create_writing_topics_and_prompts.py`: tạo 2 bảng + index + check constraint; down_revision `b8c9d0e1f2a3`.
- `app/services/cloudinary.py`: `build_writing_image_upload_signature` (dùng `cloudinary.utils.api_sign_request`, trả 503 nếu thiếu cấu hình), `is_writing_image_url`, `get_writing_image_folder`.
- `app/schemas/writing.py`: payload/response cho topic, prompt, chữ ký upload; kiểm tra `image_url` thuộc đúng cloud + folder writing.
- `app/api/writing/services.py`: `WritingTopicService`, `WritingPromptService` (kiểm tra luật theo dạng câu, topic cùng kỳ thi, điều kiện publish, xóa mềm).
- `app/api/admin/writing.py`: router `/api/v1/admin/writing`; đăng ký trong `app/api/__init__.py` và `app/main.py`.

**Endpoint**
- `POST /images/signature`
- `GET/POST /topics`, `PUT/DELETE /topics/{topic_id}`
- `GET/POST /prompts`, `GET/PUT/DELETE /prompts/{prompt_id}`, `PATCH /prompts/{prompt_id}/publish`

**Bổ sung backend cho giao diện**
- `missing_publish_fields` (key: `image`, `required_words`, `static_hints`, `sample_answer`) trong mỗi item/detail câu hỏi.
- `task_type_counts` trong response danh sách (đếm theo mọi bộ lọc trừ `task_type`).
- `WritingPromptService.missing_publish_fields` trả key; thông báo 422 khi publish map sang nhãn tiếng Việt.

**Frontend — Writing Studio (admin)**
- Quyết định giao diện: editor toàn trang 2 cột (form | preview + checklist); danh sách theo switch IELTS/TOEIC + chip đếm dạng câu + toggle publish trên dòng; gợi ý nhập bằng textarea mỗi dòng 1 mục; sub-tab Chủ đề + tạo nhanh chủ đề trong editor; Ctrl+S lưu nháp; xác nhận khi rời editor có thay đổi chưa lưu.
- `features/admin/writing/writingTypes.ts`, `writingConstants.ts`, `writingForm.ts`, `writingApi.ts`.
- `features/admin/writing/components/`: `AdminWritingStudioTab`, `WritingPromptList`, `WritingPromptEditor`, `WritingPromptPreview`, `WritingImageUploader`, `WritingTopicSelect`, `WritingTopicManager`.
- `AdminSidebar` (tab `writing-studio`), `AdminTopBar` (tiêu đề), `AdminDashboardPage` (render tab).

### Kiểm tra
- Import toàn bộ app thành công; OpenAPI có đủ 11 operation dưới `/api/v1/admin/writing`.
- `pyflakes` trên các file mới: không có cảnh báo.
- Chữ ký Cloudinary sinh đúng với cấu hình giả; `is_writing_image_url` chấp nhận URL đúng cloud/folder (có hoặc không có `v<version>`), từ chối cloud khác hoặc folder khác.
- `alembic heads` = `c9d0e1f2a3b4`; SQL upgrade/downgrade render offline đúng. Chưa áp migration vào DB.
- Frontend: `tsc -b` pass, `eslint src/features/admin` pass, `vite build` pass (cảnh báo chunk > 500 kB có sẵn từ trước).

### Hạn chế đã biết
- Chuyển tab sidebar admin khi editor còn thay đổi chưa lưu sẽ mất thay đổi không hỏi lại (chỉ nút "Danh sách" và đóng/tải lại trình duyệt có xác nhận).

### Việc để lại cho feature sau
- ~~F2: chặn xóa mềm câu hỏi đang nằm trong đề thi thử đã publish.~~ (đã làm ở F2)
- F4: số từ tối thiểu và thời gian khuyến nghị theo dạng câu (constants).

## F2 — Ghép đề thi thử (backend + giao diện admin)
Trạng thái: Hoàn thành code, chờ user kiểm thử (2026-11-02)

### Quyết định đã chốt
- Thời lượng cố định theo kỳ thi trong config (`writing_ielts_test_duration_minutes`, `writing_toeic_test_duration_minutes` = 60).
- Chỉ ghép câu đã publish; không unpublish/xóa mềm được câu nằm trong đề đã publish (409); xóa mềm câu thì tự gỡ khỏi đề nháp.
- Đề đã publish chỉ sửa tiêu đề; đổi câu phải unpublish trước (409).
- Một câu dùng được ở nhiều đề (hiện cảnh báo "Dùng trong N đề"); trong một đề không trùng câu.
- Giao diện khung slot cố định; lưu nháp khi còn slot trống; publish khi đủ slot; chỉ xóa mềm đề chưa publish.

### Thay đổi
**Backend**
- `app/core/constants.py`: `WRITING_TEST_STRUCTURE` (IELTS 2 slot, TOEIC 8 slot theo thứ tự).
- `app/core/config.py`: thời lượng đề theo kỳ thi.
- `app/models/writing.py`: `WritingTest` (xóa mềm), `WritingTestItem` (unique `(test_id, order_index)` và `(test_id, prompt_id)`).
- `migrations/versions/d0e1f2a3b4c5_create_writing_tests_and_items.py` (down_revision `c9d0e1f2a3b4`).
- `app/schemas/writing.py`: payload/response đề thi thử; `test_count` trong item câu hỏi.
- `app/api/writing/services.py`: `WritingTestService` (kiểm tra slot theo cấu trúc, dạng câu, câu đã publish, không trùng; publish khi đủ slot; xóa mềm đề chưa publish); `WritingPromptService.count_tests_by_prompt`, chặn unpublish/xóa câu trong đề đã publish, gỡ câu khỏi đề nháp khi xóa mềm.
- `app/api/admin/writing.py`: `GET/POST /tests`, `GET/PUT/DELETE /tests/{test_id}`, `PATCH /tests/{test_id}/publish`; `test_count` trong response câu hỏi.

**Frontend**
- `writingTypes.ts`, `writingConstants.ts` (`WRITING_TEST_STRUCTURE`, `getTestSlotLabel`), `writingApi.ts` (API đề thi thử).
- `WritingTestList` (tiến độ ghép, thời gian, toggle publish, xóa), `WritingTestEditor` (slot cố định, Ctrl+S, xác nhận rời trang), `WritingPromptPicker` (popup chọn câu đã publish cùng dạng, cảnh báo dùng trong N đề).
- `AdminWritingStudioTab`: thêm sub-tab "Đề thi thử"; `WritingPromptList`: hiện "Dùng trong N đề thi thử".

### Kiểm tra
- Backend: import app OK; OpenAPI có 6 operation `/tests`; `pyflakes` sạch; `alembic heads` = `d0e1f2a3b4c5`; SQL migration render offline đúng. Chưa áp migration vào DB.
- Frontend: `tsc -b`, `eslint src/features/admin`, `vite build` pass.

## F3 — Gợi ý & bài mẫu theo band + AI sinh gợi ý cho admin
Trạng thái: Hoàn thành code, chờ user kiểm thử (2026-11-02)

### Quyết định đã chốt
- Mỗi câu hỏi có bộ gợi ý (dàn ý, từ vựng, cấu trúc câu) + bài mẫu riêng cho từng mức band; 3 mức trong config (IELTS 5.5/6.5/7.5, TOEIC 140/170/200).
- Bỏ `difficulty` khỏi câu hỏi writing (battle dịch thuật giữ nguyên).
- Publish câu hỏi khi đủ ảnh/từ bắt buộc theo dạng + ít nhất 1 mức hoàn chỉnh.
- AI: 1 lần gọi sinh trọn bộ cho 1 mức; nội dung song ngữ; kết quả hiện ở khung xem trước, admin bấm "Áp dụng"; không tự lưu DB.
- Dữ liệu test cũ: migration bỏ cột cũ, chuyển mọi câu hỏi và đề thi thử về nháp.

### Thay đổi
**Backend**
- `app/core/config.py`: `writing_ielts_target_levels`, `writing_toeic_target_levels`, `writing_image_fetch_timeout_seconds`, `rate_limit_ai_writing_guide`.
- `app/core/constants.py`: `WRITING_PUBLISH_FIELD_GUIDES` thay cho key static_hints/sample_answer.
- `app/models/writing.py`: bỏ `difficulty`, `static_hints`, `sample_answer`; thêm `WritingPromptGuide` (unique `(prompt_id, target_level)`) và quan hệ `WritingPrompt.guides`.
- `migrations/versions/e1f2a3b4c5d6_writing_prompt_guides_by_level.py` (down_revision `d0e1f2a3b4c5`).
- `app/schemas/writing.py`: `WritingGuideContent`, `WritingGuidePayload`, `guides` trong payload/detail, `complete_levels` trong item, `WritingTargetLevelsResponse`, `GenerateWritingGuidePayload`; gom kiểm tra `image_url` vào `_clean_writing_image_url`.
- `app/api/writing/services.py`: `get_writing_target_levels`, `ensure_target_level`, `complete_levels`, `_validate_guides`, `_apply_guides` (cập nhật tại chỗ theo mức); `validate_task_rules` thành public; eager-load `guides`; bỏ lọc `difficulty`.
- `app/ai/gemini_types.py` (`InlineData`, `Part.inline_data`), `app/ai/client.py` (tham số `images`), `app/ai/call_log.py` (`writing_guide_generation`), `app/ai/schemas.py` (`WritingGuideAIResponse`), `app/ai/prompts/writing_guide.py`, `app/ai/services/writing_guide_generator.py` (tải ảnh Cloudinary → base64).
- `app/api/admin/writing.py`: `GET /target-levels`, `POST /prompts/ai-guide` (rate limit; 502 khi không tải được ảnh; 500 khi AI lỗi).

**Frontend**
- `writingTypes.ts`, `writingConstants.ts`, `writingApi.ts` (`getTargetLevels`, `generateGuide` timeout 120s), `writingForm.ts` (guide theo mức, checklist 3 cấp save/publish/optional).
- `WritingGuideEditor` (tab band có chấm trạng thái, nút AI theo band, khung xem trước Áp dụng/Bỏ, ô nhập thủ công).
- `WritingPromptEditor` (bỏ độ khó, dùng `WritingGuideEditor`), `WritingPromptPreview` (gợi ý theo band đang chọn), `WritingPromptList` (bỏ độ khó, cột "Band hoàn chỉnh"), `WritingPromptPicker` (hiện band thay độ khó), `AdminWritingStudioTab` (nạp mức band).

### Nguồn đã kiểm chứng
- Gemini image understanding: `inline_data {mime_type, data}`, PNG/JPEG/WEBP/HEIC/HEIF, request ≤ 20MB.
- TOEIC Q1–5: dùng 2 từ cho sẵn theo thứ tự bất kỳ, chấm ngữ pháp + liên quan ảnh (ETS sample). Không đưa yêu cầu "được đổi dạng từ" vào prompt vì chỉ xác nhận được ở TOEIC Bridge.

### Kiểm tra
- Backend: `pyflakes` sạch; import app OK; payload Gemini có `inlineData` trước phần text; `alembic heads` = `e1f2a3b4c5d6`; SQL migration render offline đúng. Chưa gọi Gemini thật, chưa áp migration.
- Frontend: `tsc -b`, `eslint src/features/admin`, `vite build` pass.

## F4 — Người học làm bài: API + giao diện (chưa chấm)
Trạng thái: Hoàn thành code, chờ user kiểm thử (2026-11-02)

### Quyết định đã chốt
Xem plan mục 26–34: thi thử chỉ đề trọn bộ, không chọn band; luyện tập chọn band khi bắt đầu (đổi được), gợi ý AI sinh khi cần + cache; bỏ luật publish "ít nhất 1 band"; quota luyện tập trừ khi nộp, thi thử trừ khi bắt đầu; 1 bài đang làm mỗi câu / 1 thi thử mỗi tài khoản; Free lưu nháp trên trình duyệt, Pro thêm lưu server; gộp Lịch sử + Tất cả bài viết, bỏ "phút hoạt động"; đề xuất + đổi đề + kho đề.

### Thay đổi
**Backend**
- Điều chỉnh F3: bỏ `WRITING_PUBLISH_FIELD_GUIDES`; `missing_publish_fields` chỉ còn ảnh/từ bắt buộc.
- `app/core/config.py`: thời gian khuyến nghị và số từ tối thiểu theo dạng câu, grace nộp bài, quota luyện tập/thi thử Free/Pro, kích thước trang, rate limit gợi ý cho người học.
- `app/core/constants.py`: mode và trạng thái attempt.
- `app/models/writing.py`: `WritingAttempt` (partial unique: 1 luyện tập in_progress mỗi (user, prompt), 1 thi thử in_progress mỗi user), `WritingAnswer` (snapshot đề, nội dung, số từ, saved_at).
- `migrations/versions/f2a3b4c5d6e7_create_writing_attempts_and_answers.py` (down_revision `e1f2a3b4c5d6`).
- `app/core/permissions.py`: `reserve_writing_quota`; `app/api/profile/services.py`: thêm 2 quota Writing vào danh sách quota.
- `app/schemas/writing_learner.py`, `app/api/writing/learner_services.py`, `app/api/writing/writing.py` (router `/api/v1/writing`, 13 operation): meta, topics, gợi ý đề, kho đề, đề thi thử, tạo/tiếp tục bài, xem bài (tự expire khi quá hạn + grace), đổi band, gợi ý theo band (AI + cache), lưu nháp (Pro), nộp, bỏ bài, tiếp tục học, lịch sử + thống kê.

**Frontend**
- Admin: bỏ điều kiện band khỏi checklist publish; chú thích band là tùy chọn.
- `features/writing/`: types, API, constants, `writingDraftStorage` (localStorage có try/catch, báo lỗi khi không lưu được).
- Component: `WritingLearningPage` (điều hướng nội bộ, nhớ kỳ thi đã chọn), `WritingHomePage`, `WritingPromptBankPage`, `WritingHistoryPage`, `WritingWorkspacePage`, `WritingPromptPanel`, `WritingGuidePanel`, `WritingBandSelect`, `WritingTaskIcon`.
- `AppSidebar`: mục "Học Writing"; `App.tsx`: render `WritingLearningPage` cho tab `learning`.

### Kiểm tra
- Backend: import app OK; OpenAPI có 13 operation `/api/v1/writing`; pyflakes sạch trên file mới (cảnh báo có sẵn ở `exam.py`, `battle.py`); `alembic heads` = `f2a3b4c5d6e7`; partial unique index render đúng. Chưa áp migration, chưa gọi API thật.
- Frontend: `tsc -b` pass; ESLint sạch trên `features/writing`, `features/admin`, `components/layout` (2 lỗi ESLint có sẵn trong `App.tsx` dòng 79, 220 không thuộc thay đổi này); `vite build` pass.

### Hạn chế đã biết
- Q1–5 TOEIC "8 phút" lấy từ nguồn thứ ba, chưa xác minh với ETS (giá trị trong config).
- Tự nộp khi hết giờ chỉ chạy khi tab còn mở (đúng quyết định #5); bài trống khi hết giờ sẽ không được nộp và chuyển expired.

## F5 — Chấm điểm IELTS/TOEIC + giao diện kết quả
Trạng thái: Hoàn thành code, chờ user kiểm thử (2026-11-03)

### Nguồn chính thức đã đọc
- ETS TOEIC Score User Guide (S&W): Q1–5 thang 0–3, Q6–7 0–4, Q8 0–5; tiêu chí từng dạng; thang 0–200 bước 10; 9 mức năng lực; câu khó đóng góp nhiều hơn; không công bố bảng quy đổi (equating theo đề).
- ETS TOEIC Examinee Handbook (S&W): scoring guide chi tiết từng mức điểm cho Q1–5, Q6–7, Q8.
- ETS Sample Tests 2025: Q1–5 8 phút, được đổi dạng từ và thứ tự; Q6–7 10 phút/email; Q8 30 phút, ≥ 300 từ.
- IELTS Writing Key Assessment Criteria + Band Descriptors (05/2023): 4 tiêu chí ngang nhau mỗi task, Task 2 "carries more weight"; IELTS.org mô tả ~1/3 – 2/3. Quy tắc làm tròn band Writing không có trong tài liệu chính thức.

### Quyết định đã chốt
- Bài viết lại + bài mẫu: luyện tập theo band mục tiêu; thi thử theo mức cấu hình ngay trên điểm tổng đạt được (cao nhất nếu đã vượt).
- TOEIC 0–200: luật xác định mức theo mô tả mức ETS (`writing_toeic_level_rules` trong config), nội suy trong khoảng theo tổng điểm thô, bước 10; hiển thị kèm khoảng mức và ghi chú "quy đổi nội bộ".
- IELTS: band task = trung bình 4 tiêu chí (band nguyên), band Writing thi thử = (T1 + 2×T2)/3; làm tròn 0.5 gần nhất (nửa lên) — quy tắc tự chọn, ghi "AI ước tính".
- Chấm lỗi sau `evaluation_max_attempts` lần: người học bấm "Chấm lại" (không trừ lượt, rate limit); admin chấm lại ở F7; không hoàn lượt.

### Thay đổi
**Backend**
- `app/core/constants.py`: trạng thái `grading/graded/failed`, `WRITING_ATTEMPT_SUBMITTED_STATUSES`, khóa và nhãn tiêu chí IELTS/TOEIC, thang tối đa TOEIC theo dạng.
- `app/core/config.py`: `writing_evaluation_job_timeout_seconds`, `writing_evaluation_lock_ttl_seconds`, `writing_evaluation_retry_delay_seconds`, `writing_grading_concurrency`, `writing_toeic_level_rules`, `rate_limit_writing_regrade`.
- `app/models/writing.py` + `migrations/versions/a3b4c5d6e7f8_writing_grading_results.py`: cột kết quả attempt/answer, mở rộng check constraint trạng thái.
- `app/ai/prompts/writing_grading.py` (rubric IELTS diễn giải từ band descriptors, rubric TOEIC theo scoring guide ETS), `app/ai/services/writing_grader.py`, schema `WritingGradeAIResponse`/`WritingRewriteAIResponse`, `action_type` `writing_grading`; `format_target_level` dùng chung; prompt gợi ý TOEIC Q1–5 thêm "được đổi dạng từ".
- `app/api/writing/scoring.py`: làm tròn band, band task/Writing, quy đổi TOEIC theo mức, chọn mức phản hồi.
- `app/api/writing/grading_service.py`: lock Redis, chấm song song có giới hạn, lưu từng câu khi xong, kiểm tra output theo rubric, viết lại + bài mẫu (cache gợi ý), thử lại có trễ, đánh dấu failed, phục hồi bài kẹt.
- `app/api/writing/learner_services.py`: `ensure_prompt_guide`/`find_prompt_guide` dùng chung; enqueue chấm khi nộp; `regrade_attempt`; trạng thái "đã nộp" gồm submitted/grading/graded/failed.
- `app/core/queue.py`: `enqueue_writing_evaluation`; `app/worker.py`: job `evaluate_writing_job` + phục hồi trong cron.
- API: `GET /attempts/{id}` trả kết quả; `POST /attempts/{id}/regrade`; lịch sử trả `overall_score`, `max_score`.

**Frontend**
- Types/constants/API: trạng thái mới, kết quả chấm, `formatWritingScore`, `getToeicLevelRange`, `regradeAttempt`.
- `WritingResultView`: thẻ điểm tổng, nhận xét chung, thẻ tiêu chí, bài làm tô lỗi (hover xem sửa), danh sách sửa lỗi, bài viết lại, bài mẫu.
- `WritingWorkspacePage`: poll khi đang chấm, hiển thị kết quả khi graded, nút "Chấm lại" khi failed, điểm ở góc tiêu đề.
- `WritingHomePage`, `WritingHistoryPage`: hiển thị điểm bài đã chấm.

### Kiểm tra
- Backend: pyflakes sạch; import app + worker OK (2 job đăng ký); endpoint regrade có trong OpenAPI; kiểm tra tay hàm quy đổi TOEIC, band IELTS, chọn mức phản hồi, validate output AI; `alembic heads` = `a3b4c5d6e7f8`, SQL render đúng. Chưa gọi Gemini thật, chưa áp migration.
- Frontend: `tsc -b`, ESLint (writing, admin, layout), `vite build` pass.

## F6 — Nút "Xin gợi ý" khi luyện tập
Trạng thái: Hoàn thành code, chờ user kiểm thử (2026-11-03)

### Quyết định đã chốt
- AI xem bản nháp đang viết, trả 2–3 gợi ý bước tiếp theo theo band mục tiêu + tối đa 3 lỗi nổi bật; không chấm điểm, không viết hộ.
- Giới hạn theo bài: Free 3, Pro 10 (config); chỉ trừ khi AI trả kết quả (giữ lượt nguyên tử trước khi gọi, trả lại khi AI lỗi).
- Chỉ bài luyện tập đang làm; bản nháp tối thiểu 20 từ (config); bản nháp gửi từ client.

### Thay đổi
**Backend**
- `app/core/config.py`: `writing_draft_feedback_free_limit`, `writing_draft_feedback_pro_limit`, `writing_draft_feedback_min_words`, `rate_limit_writing_draft_feedback`.
- `app/models/writing.py` + `migrations/versions/b4c5d6e7f8a9_writing_answer_hint_count.py`: cột `writing_answers.hint_count`.
- `app/ai/prompts/writing_grading.py`, `app/ai/services/writing_grader.py` (`give_draft_feedback`), `app/ai/schemas.py` (`WritingDraftFeedbackAIResponse`), `action_type` `writing_draft_feedback`.
- `app/api/writing/learner_services.py`: `get_draft_feedback_limit`, `request_draft_feedback`.
- `app/api/writing/writing.py`: `POST /attempts/{id}/answers/{order}/feedback`; chi tiết bài trả `draft_feedback_limit`, mỗi câu trả `hint_count`.

**Frontend**
- Types/API: `DraftFeedback`, `requestDraftFeedback`.
- `WritingDraftFeedbackCard`; `WritingWorkspacePage`: nút "Xin gợi ý (còn X lượt)", thẻ gợi ý trong cột đề bài.

### Kiểm tra
- Backend: pyflakes sạch; endpoint có trong OpenAPI; `alembic heads` = `b4c5d6e7f8a9`. DB local đang ở `a3b4c5d6e7f8`, chưa áp migration F6.
- Frontend: `tsc -b`, ESLint `features/writing`, `vite build` pass.

## Seed dữ liệu mẫu (2026-11-03)
- `materials/writing/seed_writing.json`: 9 chủ đề, IELTS 4 Task 1 (số liệu biểu đồ) + 6 Task 2, TOEIC 10 câu tả tranh + 4 email + 3 essay, 4 đề thi thử (2 IELTS, 2 TOEIC). Tất cả publish; không sinh sẵn gợi ý band.
- `backend/scripts/seed_writing.py`: chạy lại an toàn (bỏ qua chủ đề trùng slug, câu hỏi trùng kỳ thi + dạng + tiêu đề, đề trùng tiêu đề); vẽ biểu đồ SVG và upload lên Cloudinary `EngBattle/writing/seed_<key>` dạng PNG (overwrite).
- Ảnh TOEIC Q1–5 là **ảnh tạm**: avatar động vật mặc định (SVG, folder `default_avatars`) theo yêu cầu user — cần thay bằng ảnh thật.
- Đã chạy: `alembic upgrade head` (lên `b4c5d6e7f8a9`) và seed; kiểm tra DB và tải lại 1 biểu đồ từ Cloudinary (200, image/png).

## F7 — Admin theo dõi bài làm + chấm lại
Trạng thái: Hoàn thành code, chờ user kiểm thử (2026-11-03)

### Quyết định đã chốt
- Admin theo dõi bài làm và chấm lại bài lỗi (từng bài hoặc tất cả bài lỗi của kỳ thi); không chấm lại bài đã có điểm, không sửa điểm tay.
- Luật quy đổi TOEIC giữ trong config (`WRITING_TOEIC_LEVEL_RULES`); admin chỉ xem.
- DB giữ lỗi kỹ thuật lần chấm cuối cho admin; người học chỉ thấy thông báo chung.

### Thay đổi
**Backend**
- `app/api/writing/grading_service.py`: `evaluation_error` lưu lỗi kỹ thuật cả khi chuyển `failed`; bài kẹt quá số lần lưu `STUCK_GRADING_EXHAUSTED_ERROR`.
- `app/api/writing/writing.py`: API người học trả `GRADING_FAILED_MESSAGE` thay cho lỗi kỹ thuật.
- `app/utils/date.py`: `get_vietnam_today_start`.
- `app/api/writing/admin_attempt_services.py`: danh sách + bộ đếm (chờ chấm, đang chấm, lỗi, đã chấm hôm nay), chi tiết, chấm lại từng bài, chấm lại tất cả bài lỗi.
- `app/schemas/writing_admin_attempt.py`; `app/api/admin/writing.py`: `GET /attempts`, `GET /attempts/{id}`, `POST /attempts/{id}/regrade`, `POST /attempts/regrade-failed`, `GET /toeic-level-rules`.

**Frontend (admin)**
- Types, API, nhãn trạng thái/chế độ, `formatAdminWritingScore`.
- `WritingAttemptMonitor` (thẻ đếm bấm để lọc, tìm email/tiêu đề, lọc trạng thái/chế độ, bảng, chấm lại tất cả bài lỗi, bảng luật TOEIC chỉ đọc), `WritingAttemptDetailModal` (người học, trạng thái, lỗi kỹ thuật, từng câu, nhận xét AI, chấm lại); sub-tab "Bài làm" trong `AdminWritingStudioTab`.

### Kiểm tra
- Backend: pyflakes sạch; 5 operation mới trong OpenAPI; chạy thử truy vấn danh sách + bộ đếm trên DB local (đọc).
- Frontend: `tsc -b`, ESLint (`features/admin`, `features/writing`), `vite build` pass.

---

## F8 — Tách Học Writing và Thi thử Writing
Trạng thái: Hoàn thành code, chờ kiểm thử (2026-11-02)

### Quyết định đã chốt
- Hai feature riêng: luyện tập là `learn-writing`, thi thử là `mock-writing`. Không dùng "test" vì dễ nhầm với test tự động; không dùng "exam" vì trùng `api/exams` và `exam_type`.
- Tách ở cả frontend và backend; code dùng chung đặt trong thư mục chung riêng.
- Mỗi bên có đủ bộ API riêng; gọi sai chế độ trả 404.
- Hai workspace riêng; phần giống nhau đưa vào `writing-shared`.
- Sidebar có hai mục: "Học Writing" và "Thi thử Writing".
- Mỗi tab có lịch sử riêng.
- Trang Thi thử Writing gồm:
  - chọn kỳ thi;
  - lượt thi còn lại trong ngày;
  - banner bài đang thi dở;
  - danh sách đề, kèm điểm cao nhất và số lần đã nộp;
  - lịch sử thi thử có phân trang.

### Thay đổi
**Backend**
- `app/api/learn_writing/`: `router.py` và `services.py` (`LearnWritingService`); router `/api/v1/learn-writing` có 15 operation.
- `app/api/mock_writing/`: `router.py` và `services.py` (`MockWritingService`); router `/api/v1/mock-writing` có 10 operation.
- `app/api/writing/attempt_services.py`: các thao tác bài làm dùng chung, nhận `mode` (lấy bài, lưu, nộp kèm quota tùy chọn, chấm lại, bỏ bài, lịch sử, bài gần đây, bài đang làm, hết hạn), cùng `ensure_prompt_guide`.
- `app/api/writing/attempt_responses.py`: các hàm dựng response dùng chung.
- Schemas:
  - `writing_attempt.py` dùng chung;
  - `learn_writing.py`;
  - `mock_writing.py`.
- Đã xóa: `app/api/writing/writing.py`, `learner_services.py`, `app/schemas/writing_learner.py`.
- Lịch sử bỏ phần thống kê theo chế độ và tham số `date_to` (frontend không dùng).
- Router đặt tên `router.py` để pytest không quét nhầm.

**Frontend**
- `features/writing-shared/`:
  - kiểu dữ liệu và hằng số;
  - lưu nháp local;
  - `createWritingAttemptApi`;
  - hook `useWritingMeta`, `useWritingAnswerDrafts`, `useWritingGradingPoll`, `useWritingSaveShortcut`;
  - component `WritingAnswerEditor`, `WritingAttemptAlerts`, `WritingServerSaveButton`, `WritingPromptPanel`, `WritingResultView`, `WritingTaskIcon`, `WritingMetaStatus`.
- `features/learn-writing/`: trang gốc, trang chủ, kho đề, lịch sử, workspace luyện tập, gợi ý theo band, nhận xét nháp, chọn band.
- `features/mock-writing/`: trang gốc, trang chủ thi thử, workspace thi (đồng hồ, tab câu, tự nộp khi hết giờ).
- Đã xóa `features/writing/` và `features/mock-test/`.
- Tab sidebar đổi thành `learn-writing` và `mock-writing`.

### Kiểm tra
- Backend: pyflakes sạch, `app.main` import được, OpenAPI liệt kê đủ route mới.
- Đã chạy thử meta, danh sách đề, kho đề và chủ đề trên DB local (chỉ đọc).
- Frontend: `tsc -b`, ESLint và `vite build` đều qua.

## F9 — Hộp xác nhận tự viết
Trạng thái: Hoàn thành code, chờ kiểm thử (2026-11-02)

### Quyết định đã chốt
- Phạm vi toàn ứng dụng: thay 21 lệnh `window.confirm` và 2 lệnh `alert`.
- Cách gọi: `const { confirm, notify } = useConfirmDialog(); if (!(await confirm({...}))) return;`.
- Làm trước F10 (dropdown chung).

### Thay đổi
- `components/ui/confirmDialogContext.ts`: kiểu tùy chọn, context, hook `useConfirmDialog` (báo lỗi nếu dùng ngoài Provider).
- `components/ui/ConfirmDialogProvider.tsx`:
  - Modal theo style `RoomExitConfirmModal`, có hai tông `primary` và `danger`.
  - Esc, nút X hoặc bấm nền: hộp xác nhận tính là hủy, hộp thông báo tính là đóng.
  - Mở hộp mới khi hộp cũ chưa đóng thì hộp cũ tính là hủy.
- `main.tsx`: bọc `App` trong `ConfirmDialogProvider`.
- Phía người học: bắt đầu thi thử, nộp và bỏ bài thi thử, nộp và bỏ bài luyện tập.
- Phía admin: duyệt và hủy đơn, publish/unpublish và xóa đề đấu, vô hiệu hóa tài khoản và đổi vai trò, xóa API key, các thao tác Writing Studio (unpublish, xóa, rời trang khi chưa lưu, chấm lại bài lỗi).

### Kiểm tra
- `tsc -b`, ESLint và `vite build` đều qua.
- Không còn `window.confirm` hay `alert` trong `src`.

## F10 — Dropdown chung
Trạng thái: Hoàn thành code, chờ kiểm thử (2026-11-02)

### Quyết định đã chốt
- Lấy theo style dropdown "Chủ đề bài thi" trong modal tạo phòng.
- Thay mọi `<select>` gốc, cùng 2 dropdown Độ khó và Thời gian trong modal tạo phòng. Dropdown Chủ đề giữ nguyên vì có trạng thái tải, nút Thử lại và mục tạo chủ đề bằng AI.

### Thay đổi
- `components/ui/Dropdown.tsx`: component generic theo kiểu giá trị (`string | number`), gồm:
  - ba cỡ: `sm` cho bộ lọc, `md` giống modal tạo phòng, `lg` cho form hồ sơ;
  - placeholder; căn menu trái hoặc phải;
  - đóng khi bấm ra ngoài, Esc hoặc Tab;
  - điều khiển bằng ↑ ↓ Enter Space;
  - `aria-haspopup`, `role="listbox"` và `role="option"`.
- Đã thay 23 `<select>`:
  - Người học: band mục tiêu, chủ đề trong kho đề, ba bộ lọc lịch sử luyện tập.
  - Hồ sơ: giới tính.
  - Admin: lượt gọi AI, trận đấu, người dùng (bộ lọc, vai trò, gói), Exam Studio, sinh đề AI, các bộ lọc Writing Studio, dạng câu hỏi, chọn chủ đề.
- `CreateRoomModal`: Độ khó và Thời gian dùng `Dropdown`; bỏ 4 state/ref và phần xử lý bấm ra ngoài của hai dropdown này.
- Đã xóa `SELECT_CLASS` và `FILTER_CLASS` không còn dùng.

### Kiểm tra
- `tsc -b` và `vite build` qua; không còn `<select>` trong `src`.
- ESLint sạch trên các file đã sửa. 6 lỗi còn lại có từ trước, ở các file không đụng tới: `BattlePage`, `FindRoomModal`, `RoomExitConfirmModal`.

## Chỉnh sửa sau F10 — Bỏ card "Tiếp tục học"
- Trang Học Writing bỏ card "Tiếp tục học". Link "Lịch sử học tập" ở đầu trang và tiêu đề trang lịch sử đổi thành "Các câu đã làm".
- Bỏ API `GET /learn-writing/attempts/continue`, `WritingAttemptService.list_recent_attempts`, `learnWritingApi.getContinueAttempts` và cấu hình `writing_continue_list_size` vì không còn chỗ nào dùng.

<!--
Mẫu cho mỗi feature:

## Fx — <Tên>
Trạng thái: Hoàn thành (YYYY-MM-DD)

### Quyết định đã chốt
-

### Thay đổi
**Backend**
-

**Frontend**
-

### Kiểm tra
- Build / lint / import check:

### Production Readiness Report (tóm tắt)
- Patterns:
- Best practices:
- Dead code:
- Regression:
- Hardcoding:
- Verdict:
-->
