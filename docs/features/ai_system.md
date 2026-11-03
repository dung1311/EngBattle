# Hệ thống AI — Danh sách tính năng

Plan cải thiện: `docs/plans/ai_system.md`.

## Tổng quan kỹ thuật
- Mọi lời gọi đi qua `GeminiClient.generate_structured` (`backend/app/ai/client.py`): ép đầu ra JSON theo schema Pydantic (Gemini đảm bảo JSON đúng cú pháp; server parse bằng `json.loads`, JSON hỏng thì báo lỗi kèm `finishReason`, không tự sửa), xoay vòng nhiều API key (cooldown trong Redis khi gặp 429/key lỗi), retry có backoff với lỗi 500/503/504.
- Model theo từng tác vụ, bảng giá model, danh sách key, `temperature_eval` (mặc định 0.2), `temperature_gen` (mặc định 0.7), mức thinking và cooldown do admin cấu hình, lưu trong `system_settings` (key `ai_settings`, API key được mã hóa).
- **Model theo tác vụ:** `ai_settings.models` (mặc định mọi tác vụ dùng `gemini-3.5-flash-lite`, seed bởi migration `b0c1d2e3f4a5`). Client tự chọn model theo tác vụ; các service không truyền model.
- **Bảng giá model:** `ai_settings.model_pricing` (USD / 1 triệu token: đầu vào, đầu vào cache, đầu ra kể cả thinking), admin sửa trong trang Cấu hình AI. Không lưu được cấu hình nếu một tác vụ dùng model chưa có giá. Chi phí ước tính tính theo model của từng lần gọi; model đã dùng mà chưa có giá được liệt kê thành cảnh báo trên trang thống kê.
- **Mức suy luận (thinking) theo tác vụ:** admin chỉnh trong trang Cấu hình AI (`thinking_levels` trong `ai_settings`, gửi lên Gemini dưới dạng `generationConfig.thinkingConfig.thinkingLevel`, giá trị `minimal`/`low`/`medium`/`high`). Mặc định do migration `f8a9b0c1d2e3` seed: chấm Writing = `medium`, các tác vụ khác = `minimal` (mặc định của Flash-Lite). Token suy luận tính giá như token đầu ra.
- **Chạy AI qua task nền:** tạo phòng có đề AI, admin tạo đề AI, admin sinh gợi ý Writing, gợi ý luyện tập, bài viết lại, bài mẫu và nhận xét bản nháp chạy trong worker ARQ (`run_ai_task_job`). API kiểm tra quyền và quota rồi trả về task (HTTP 202); nội dung đã lưu sẵn (gợi ý, bài viết lại, bài mẫu) được trả ngay dưới dạng task `succeeded`. Trạng thái task lưu ở Redis key `ai_task:{id}` (TTL `ai_task_ttl_seconds`), frontend poll `GET /api/v1/ai-tasks/{id}`. Task lỗi sẽ hoàn quota và lưu mã lỗi cùng thông báo; khi job vượt `ai_task_job_timeout_seconds`, task được ghi lỗi 504. Frontend lưu task nhận xét bản nháp đang chờ vào `sessionStorage`, nên sau khi tải lại trang vẫn nhận được kết quả.
- Mỗi request HTTP được ghi log token (`ai_api_logs`): model, người dùng, tier, loại tác vụ, token vào/ra/thinking/cache. Admin xem chi phí ước tính theo tier, theo tác vụ và theo người dùng.

## Danh sách tính năng

| # | Tính năng | Người dùng | Action log | Prompt | Ngôn ngữ prompt | Temperature |
|---|---|---|---|---|---|---|
| 1 | Chấm battle dịch câu: một lần gọi chấm toàn phòng, so sánh các thí sinh với nhau | Mọi người chơi | `evaluation` | `prompts/evaluation.py` — `SYSTEM_CO_EVALUATION_INSTRUCTION` + `build_co_evaluation_prompt` | Tiếng Việt | eval |
| 2 | Chấm bù từng câu khi lần chấm toàn phòng trả thiếu | Tự động | `evaluation` | `SYSTEM_EVALUATION_INSTRUCTION` + `build_sentence_evaluation_prompt` | Tiếng Việt | eval |
| 3 | Tạo đề dịch bằng AI | Admin, người dùng, phòng | `exam_generation` | `prompts/exam_generation.py` | Tiếng Việt | gen |
| 4 | Chấm Writing theo rubric chính thức (IELTS Task 1/2, TOEIC Q1–8) | Luyện tập, thi thử | `writing_grading` | `prompts/writing_grading.py` — `SYSTEM_WRITING_GRADING_INSTRUCTION` + `build_writing_grading_prompt` | Tiếng Anh | eval |
| 5 | Bài viết lại theo trình độ | PRO | `writing_rewrite` | `SYSTEM_WRITING_REWRITE_INSTRUCTION` + `build_writing_rewrite_prompt` | Tiếng Anh | eval |
| 6 | Gợi ý khi đang viết | Free 3 / PRO 10 lần mỗi bài, 5 / 30 lần mỗi ngày | `writing_draft_feedback` | `SYSTEM_WRITING_DRAFT_FEEDBACK_INSTRUCTION` + `build_writing_draft_feedback_prompt` | Tiếng Anh | eval |
| 7 | Dàn ý, từ vựng, cấu trúc câu, bài mẫu theo mức điểm (cache theo đề × mức điểm) | Học viên, admin | `writing_guide_generation` | `prompts/writing_guide.py` | Tiếng Việt | gen |

- **Mô tả dạng bài Writing dùng chung:** cả 4 prompt Writing (chấm, viết lại, gợi ý khi viết, bài mẫu) nhận cùng một mô tả tiếng Anh về dạng bài và yêu cầu chính (`app/ai/prompts/writing_tasks.py`).

- **Đo độ chính xác khi chấm Writing:** `backend/scripts/benchmark_writing_grading.py <dataset.json> [--runs N]` chấm lại bộ bài đã có band của examiner bằng đúng hàm chấm của hệ thống và in độ lệch (MAE, lệch trung bình có dấu, tỉ lệ lệch ≤ 0.5). Định dạng dữ liệu: `backend/scripts/benchmark/writing_benchmark.example.json`; dữ liệu thật (có bản quyền) chỉ để ở máy local, đã gitignore.

## Chi tiết từng tính năng

### 1–2. Chấm battle dịch câu
- **Lọc ở server (không gọi AI):** câu bỏ trống → 0 điểm; câu spam (ít hơn 4 ký tự hoặc không có chữ Latin) → 0 điểm; câu trùng khớp bản dịch mẫu (bỏ hoa thường và dấu câu cuối) → 100 điểm.
- **Chấm toàn phòng:** chỉ những bản dịch cần chấm được gửi cho AI, gom vào một prompt và liệt kê cạnh nhau theo từng câu. Kết quả đã chấm sẵn (bỏ trống, không hợp lệ, trùng bản dịch mẫu) chỉ được tóm tắt theo từng thí sinh để AI tham khảo khi nhận xét tổng quan; AI vẫn phải viết nhận xét tổng quan cho mọi thí sinh.
  - Thí sinh chỉ xuất hiện dưới nhãn ẩn danh `[P1]`, `[P2]`… gán ngẫu nhiên mỗi trận; prompt không chứa tên hay ID.
  - Thứ tự thí sinh được xáo ngẫu nhiên ở từng câu.
  - Mỗi bản dịch nằm giữa `<<<BẢN_DỊCH … BẢN_DỊCH>>>`; system prompt yêu cầu bỏ qua mọi chỉ dẫn nằm bên trong.
  - Nhận xét nhắc tới đối thủ theo nhãn; server thay nhãn bằng tên hiển thị trước khi lưu.
- **4 tiêu chí (số nguyên 0–100, mỗi tiêu chí có 4 mốc 90–100 / 70–89 / 40–69 / 0–39):** Accuracy 35%, Grammar 25%, Vocabulary 20%, Naturalness 20% (`TRANSLATION_CRITERION_WEIGHTS`).
- **Đầu ra:** điểm và nhận xét từng câu, nhận xét tổng quan trận, điểm mạnh và điểm cần cải thiện của từng thí sinh.
- **Chấm bù:** câu nào AI trả thiếu sẽ được chấm riêng song song (tính năng 2).
- **Điểm:** AI chỉ trả điểm 4 tiêu chí; server kiểm tra mỗi điểm nằm trong 0–100 (sai thì báo lỗi và chấm lại), tính điểm từng câu theo trọng số, rồi tính điểm trận từ trung bình từng tiêu chí.

### 3. Tạo đề dịch
- **Đầu vào:** chủ đề (đặt giữa ký hiệu phân tách, AI coi là dữ liệu), độ khó (easy B1 / medium B2 / hard C1, quy đổi sang band IELTS và điểm TOEIC); số câu theo độ khó (dễ 5, vừa 7, khó 8).
- **Kiểm duyệt chủ đề:** AI trả `topic_allowed` trước khi biên soạn; chủ đề nhạy cảm hoặc vi phạm bị từ chối, server trả 422 kèm lý do và hoàn lượt tạo đề.
- **Đầu ra:** tiêu đề, chủ đề và các câu theo thứ tự bài văn. Mỗi câu gồm câu tiếng Việt, 2–3 bản dịch mẫu, 3–5 từ khóa và một gợi ý. Server kiểm tra đúng số câu (sai thì báo lỗi) và tự ghép đoạn văn ngữ cảnh từ các câu, nên đoạn văn luôn khớp câu.
- Đề được lưu ở dạng nháp, chưa publish.

### 4. Chấm Writing
- **Rubric IELTS:** mô tả band chính thức (bản cập nhật 5/2023), có mốc band 1–9 ở cả 4 tiêu chí.
  - Có các quy tắc chính thức: band 0 chỉ dành cho bài không viết bằng tiếng Anh hoặc học thuộc hoàn toàn; trừ điểm khi thiếu số từ hoặc viết dạng gạch đầu dòng; không tính phần chép lại đề.
  - Bài từ 20 từ trở xuống (`WRITING_IELTS_SHORT_RESPONSE_MAX_WORDS`): AI vẫn nhận xét và chỉ lỗi, nhưng server luôn đặt Band 1 cho cả 4 tiêu chí.
- **Rubric TOEIC:** scoring guide của ETS cho Q1–5 (0–3), Q6–7 (0–4), Q8 (0–5).
- **Đầu vào:** đề bài, từ bắt buộc, ảnh đề (nếu có), bài làm trong cặp ký hiệu `<<<ANSWER … ANSWER>>>`, số từ do server đếm, số từ tối thiểu.
- **Đầu ra:**
  - Mỗi tiêu chí: band (IELTS) hoặc chỉ nhận xét (TOEIC), kèm điểm mạnh và điểm yếu bằng tiếng Việt.
  - Điểm TOEIC thô, nhận xét chung.
  - Tối đa 15 lỗi (`error`) và 8 gợi ý cải thiện (`improvement`). Trường `original` phải trích nguyên văn từ bài làm để highlight.
- **Hiệu chỉnh trong prompt:** chấm đúng band mô tả, không nâng không hạ; mỗi tiêu chí chưa đạt điểm tối đa phải nêu đặc điểm cụ thể của band cao hơn còn thiếu, không nêu được thì cho band cao hơn; lỗi trong đề bài không tính là lỗi của học viên; band 9 Lexical Resource không bắt buộc có idiom.
- **Schema theo dạng bài:** mỗi dạng bài có schema đầu ra riêng; khóa tiêu chí là `enum` đúng các khóa của rubric và danh sách tiêu chí có đúng số phần tử (`minItems` = `maxItems`), Gemini thực thi khi sinh câu trả lời.
- **Kiểm tra ở server:** đủ đúng các tiêu chí và điểm nằm trong khoảng hợp lệ. Lỗi và gợi ý bị loại nếu `original` không xuất hiện nguyên văn trong bài làm hoặc chồng lấn với đoạn đã giữ (cùng quy tắc highlight của frontend, lỗi được ưu tiên trước gợi ý); giữ tối đa 15 lỗi / 8 gợi ý; số bị loại được ghi log. Nhờ vậy số đếm lỗi/gợi ý luôn bằng số đoạn được gạch chân. Band IELTS của từng task, band tổng của bài thi thử và điểm TOEIC quy đổi 0–200 đều do server tính.
- Bài trống được chấm 0 mà không gọi AI. Bài chấm lỗi được retry trong worker.

### 5. Bài viết lại
- Viết lại bài của học viên ở mức điểm phản hồi, giữ ý và cấu trúc của học viên, không viết vượt mức điểm đó.
- **Đầu vào thêm từ kết quả chấm:** các lỗi (`error`, phải sửa đúng như bản sửa đã hiện), các gợi ý cải thiện (`improvement`, chỉ áp dụng khi hợp mức điểm), điểm yếu từng tiêu chí (phải xử lý), và số từ tối thiểu của dạng bài.
- System prompt riêng; yêu cầu đúng định dạng dạng bài (TOEIC tả tranh chỉ một câu, email trả lời đủ yêu cầu), khớp số liệu trong ảnh, và coi bài làm chỉ là dữ liệu.
- Lưu vào `ai_result`, chỉ gọi AI lần đầu.

### 6. Gợi ý khi đang viết
- Không chấm điểm và không viết hộ bài.
- Các gợi ý đã đưa cho bài được lưu ở `writing_answers.draft_feedback_history` (giữ 9 gợi ý gần nhất) và gửi kèm lần sau; AI không lặp lại, chỉ nhắc ngắn nếu gợi ý cũ chưa được làm.
- **Đầu ra:** 2–3 bước tiếp theo bằng tiếng Việt và tối đa 3 lỗi ngôn ngữ quan trọng nhất (trích nguyên văn, bản sửa, giải thích).
- Server loại lỗi có `original` không nằm trong bản nháp và giữ tối đa `WRITING_DRAFT_MAX_ISSUES` (3) lỗi.

### 7. Gợi ý soạn sẵn và bài mẫu
- **Đầu ra:** 3–6 ý dàn bài, 6–12 từ vựng theo dạng "từ (loại từ): nghĩa", 3–6 cấu trúc câu (câu ví dụ — giải thích), và bài mẫu đúng mức điểm mục tiêu.
- Khi đề có ảnh, số liệu trong bài mẫu phải lấy từ ảnh.
- **Độ dài bài mẫu** (`settings.writing_sample_word_ranges`): IELTS Task 1 170–220, Task 2 270–330, TOEIC tả tranh 6–25 (một câu), email 80–150, Q8 300–360 từ. Server đếm số từ; lệch khoảng thì gọi AI lại kèm số từ thực tế, tối đa 3 lần (`writing_guide_max_attempts`), vẫn lệch thì báo lỗi.
- Lưu cache trong `writing_prompt_guides` theo đề × mức điểm.
