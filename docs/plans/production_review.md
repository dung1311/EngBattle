# Plan — Sửa lỗi rà soát production

Danh sách lỗi chi tiết: `docs/bugs/production_review.md`.

Trạng thái: **đề xuất, chưa triển khai.**
- Mỗi mục làm riêng một lượt: chốt thiết kế với người dùng trước, sửa xong thì gửi Production Readiness Report rồi chờ duyệt.
- Thứ tự dưới đây xếp theo mức nguy hiểm và theo phụ thuộc giữa các mục.

---

## Đợt 1 — Chống sập và mất dữ liệu (làm trước)

### P1. Nhả kết nối DB trước khi gọi AI — sửa BUG-01 — ✅ Đã làm
- **Đã chốt:**
  - Không thêm semaphore.
  - Thêm Redis lock cho gợi ý đề: các request đến sau sẽ chờ. Nếu chờ hết thời gian, hoặc request đầu lỗi nên không lưu được, thì trả 409.
  - Giữ pool 10 + 5 (VPS 1 core, 2 GB RAM) và khai báo `db_pool_timeout_seconds = 30`.
- **Đã làm:**
  - Gọi `await db.commit()` ngay trước khi gọi AI ở các luồng: tạo đề AI phía user, tạo phòng có đề AI, tạo đề AI phía admin, sinh gợi ý phía admin, viết lại bài.
  - Nhận xét bản nháp đã commit từ trước nên không sửa.
  - Viết lại bài: gọi `db.refresh(answer)` trước khi ghi `ai_result`, để không ghi đè bài mẫu vừa được lưu cùng lúc.
  - `ensure_prompt_guide` dùng cho cả gợi ý phía learner và bài mẫu:
    1. Commit trước khi chờ hoặc gọi AI.
    2. Giữ lock `lock:writing_guide:{prompt_id}:{level}`.
    3. Kiểm tra lại cache sau khi lấy được lock.
    4. Các request khác chờ qua `wait_for_prompt_guide`.
  - Config mới: `db_pool_timeout_seconds`, `writing_guide_lock_ttl_seconds` (300), `writing_guide_lock_wait_seconds` (100), `writing_guide_lock_poll_seconds` (2).
- **File:** `backend/app/core/config.py`, `backend/app/core/database.py`, `backend/app/api/exams/exams.py`, `backend/app/api/rooms/services.py`, `backend/app/api/admin/admin.py`, `backend/app/api/admin/writing.py`, `backend/app/api/writing/reveal_services.py`, `backend/app/api/writing/attempt_services.py`.

### P2. Chuyển mọi lần gọi AI đồng bộ sang job ARQ + poll — sửa BUG-04, BUG-11 (một phần) — ✅ Đã làm
**Đã chốt:**
- Áp dụng cho mọi endpoint AI, phía người dùng lẫn admin.
- Trạng thái task lưu trong Redis và tự xóa sau 1 giờ.
- Tạo phòng có đề AI chỉ dùng một task, làm cả việc tạo đề lẫn tạo phòng.
- Tăng `max_jobs` của worker và đặt giá trị này trong config.
- Xóa `POST /exams/generate` phía người dùng: endpoint này không được frontend dùng.
- Frontend lưu `task_id` của nhận xét bản nháp để chờ tiếp sau khi tải lại trang.

**Thiết kế:**
- **Kho task.** Key Redis `ai_task:{task_id}` chứa JSON với các trường:
  - `kind`, `owner_id`, `params`;
  - `status`: một trong `queued`, `running`, `succeeded`, `failed`;
  - `result`;
  - `error` dạng `{status_code, detail}`.
  
  TTL lấy từ `ai_task_ttl_seconds` (3600).
- **API chung.** `GET /api/v1/ai-tasks/{task_id}` trả về `{task_id, kind, status, result, error}`.
  - Trả 404 khi task không tồn tại hoặc thuộc về người khác.
  - Rate limit riêng cho việc poll.
- **Endpoint AI.** Mỗi endpoint giữ nguyên đường dẫn và làm 4 bước:
  1. Kiểm tra quyền và dữ liệu đầu vào ngay trong request (403, 404, 409, 422, 429 như hiện tại).
  2. Trừ quota.
  3. Tạo task và enqueue job.
  4. Trả về `AITaskResponse`.
  
  Nếu kết quả đã có sẵn (gợi ý đã cache, bài viết lại hoặc bài mẫu đã lưu), endpoint trả luôn `status = succeeded` kèm `result` mà không tạo job.
- **Job `run_ai_task_job(task_id)`:**
  - Đánh dấu task `running`, rồi gọi handler theo `kind`.
  - Thành công thì ghi `succeeded` kèm `result`.
  - Thất bại thì ghi `failed` kèm `error`, giữ đúng mã lỗi và thông báo như các endpoint hiện nay: 422 khi chủ đề bị từ chối, 502 khi lỗi tải ảnh, 409 khi đang tạo dở, 500 khi AI lỗi.
  - Quota và lượt xin gợi ý được hoàn ngay trong job khi thất bại.
  - Khi job bị hủy do timeout (`CancelledError`), job ghi `failed`, hoàn quota, rồi ném lại lỗi.
- **Cấu hình worker:**
  - `ai_task_job_timeout_seconds` (600), `max_tries = 1`.
  - `worker_max_jobs` (20).
  - `writing_reveal_lock_ttl_seconds` phải lớn hơn timeout của job.
- **Các loại task (`kind`):**

  | kind | Endpoint | Kết quả |
  |---|---|---|
  | `room_create` | `POST /rooms` (`is_ai_generated = true`) | Phòng (`RoomDetail`) |
  | `admin_exam_generate` | `POST /v1/admin/exams/generate` | Như response hiện tại |
  | `admin_writing_guide` | `POST /v1/admin/writing/prompts/ai-guide` | `WritingGuidePayload` |
  | `learn_guide` | `GET /learn-writing/attempts/{id}/guide` | `LearnGuideResponse` |
  | `writing_rewrite` | `POST .../rewrite` (learn và mock) | `WritingRewriteResponse` |
  | `writing_sample_answer` | `POST .../sample-answer` (learn và mock) | `WritingSampleAnswerResponse` |
  | `writing_draft_feedback` | `POST .../feedback` | `DraftFeedbackResponse` |

  Tạo phòng không dùng đề AI vẫn chạy đồng bộ như cũ.
- **Frontend:**
  - Thêm `aiTaskApi` và hàm `waitForAITask`.
  - Poll mỗi 2 giây, chờ tối đa bằng timeout của job cộng thêm một khoảng dự phòng.
  - Các hàm API hiện có vẫn trả về `Promise` với kết quả cũ, nên component gần như không phải sửa.
  - Nhận xét bản nháp: `task_id` được lưu trong `sessionStorage` theo `(attempt, câu)`, mở lại trang thì poll tiếp.
- **Sau P2:** timeout của nginx và các timeout 120 giây của frontend không còn ảnh hưởng đến luồng AI.

**Chia bước triển khai (mỗi bước có Production Readiness Report riêng):**
1. **P2.1:** hạ tầng task (kho Redis, job, API poll, config worker), `room_create`, `admin_exam_generate`, xóa `/exams/generate` phía người dùng, cùng phần frontend tương ứng. — ✅ Đã làm
   - **Backend:**
     - `app/schemas/ai_task.py`, `app/services/ai_tasks.py` (kho task, `submit_ai_task`, `run_ai_task`), `app/api/ai_tasks/router.py`.
     - `enqueue_ai_task` trong `app/core/queue.py`; `run_ai_task_job` và `AI_TASK_HANDLERS` trong `app/worker.py`.
     - Config mới: `ai_task_ttl_seconds`, `ai_task_job_timeout_seconds`, `worker_max_jobs`, `rate_limit_ai_task_poll`.
   - **Tạo phòng:** `RoomService` được tách thành `validate_room_request`, `insert_room`, `hash_room_password`, `create_room` (không AI), `submit_ai_room_creation` và `run_ai_room_creation`. `POST /rooms` khi tạo đề AI trả 202 kèm task. Mật khẩu phòng được hash trước khi lưu vào task.
   - **Admin:** `POST /v1/admin/exams/generate` trả 202 kèm task; `run_admin_exam_generation` chạy trong worker.
   - **Đã xóa:** `POST /exams/generate` phía người dùng.
   - **Frontend:** `src/lib/aiTask.ts` (`waitForAITask`), `src/constants/aiTask.ts`; `roomApi.createRoom` và `adminApi.generateExam` chờ task.
2. **P2.2:** `learn_guide`, `writing_rewrite`, `writing_sample_answer`, `admin_writing_guide`, cùng phần frontend. — ✅ Đã làm
   - **Backend:**
     - `WritingRevealService` thay `reveal_*` bằng `submit_rewrite` / `run_rewrite` và `submit_sample_answer` / `run_sample_answer`. Lock của mỗi câu được giữ khi submit và được worker nhả sau khi chạy xong.
     - `LearnWritingService` thay `get_guide` bằng `submit_guide` / `run_guide` / `build_guide_response`.
     - `run_admin_writing_guide` nằm trong `app/api/admin/writing.py`.
     - Kết quả đã có sẵn thì trả task `succeeded` ngay mà không tạo job.
     - Task có `kind` mà worker không có handler sẽ bị ghi lỗi 500, không bị kẹt.
     - `writing_reveal_lock_ttl_seconds` và `writing_guide_lock_ttl_seconds` tăng lên 660, lớn hơn timeout của job.
   - **Frontend:** `learnWritingApi.getGuide`, `revealRewrite`, `revealSampleAnswer` và `writingApi` (ai-guide) chờ task. Đã xóa hai hằng số không còn dùng là `WRITING_REVEAL_TIMEOUT_MS` và `WRITING_AI_GUIDE_TIMEOUT_MS`.
3. **P2.3:** `writing_draft_feedback`, kèm việc frontend nhớ task đang chờ. — ✅ Đã làm
   - **Backend:** `LearnWritingService` thay `request_draft_feedback` bằng ba hàm:
     - `submit_draft_feedback`: giữ trước lượt gợi ý của câu và quota trong ngày. Nếu không submit được thì trả lại cả hai.
     - `run_draft_feedback`.
     - `release_draft_feedback`: trả lại lượt gợi ý khi task lỗi hoặc job bị hủy.
   - **Frontend:** `features/learn-writing/draftFeedbackTask.ts` lưu `{taskId, orderIndex}` vào `sessionStorage` theo từng bài làm. `LearnWritingWorkspacePage` tiếp tục chờ task sau khi trang được tải lại. Đã xóa hằng số không còn dùng `LEARN_WRITING_AI_TIMEOUT_MS`.
   - **Sửa thêm lỗi sót ở P2.2:** annotation kiểu trả về của 4 route reveal (`AITaskResponse`).

### P3. Job chấm battle không bị cắt ngang — sửa BUG-03 — ✅ Đã làm
- **Đã chốt:**
  - `evaluation_job_timeout_seconds = 600` và `evaluation_lock_ttl_seconds = 660`, cao hơn thời gian xấu nhất của một lần gọi AI (khoảng 6 phút 10 giây).
  - BUG-13 không phải bug: `ExamService.delete_exam` khóa đề bằng `FOR UPDATE` và trả 409 khi đề còn được phòng nào dùng, nên qua ứng dụng không thể xóa đề giữa trận. Không sửa code.
- **Đã làm:**
  - `BattleService.run_evaluation` bắt `asyncio.CancelledError`, đưa phòng về `pending_evaluation` với lỗi `EVALUATION_TIMEOUT_MESSAGE`, rồi ném lại lỗi đó.
  - Phần ghi lỗi dùng chung được tách thành `BattleService._persist_evaluation_failure`. Hàm này rollback session rồi ghi trạng thái và lỗi.
  - Phòng bị hủy vẫn được cron chấm lại như cũ, theo giới hạn `evaluation_max_attempts`.
- **File:** `backend/app/core/config.py`, `backend/app/api/battles/services.py`.

### P4. Rời phòng không làm hỏng trận đã kết thúc — sửa BUG-02, BUG-12 — ✅ Đã làm
- **Đã chốt:** không viết script sửa dữ liệu cũ. DB local không có phòng nào bị hủy sai.
- **Đã làm:**
  - `leave_room` khóa dòng phòng (`lock=True`).
  - Khi phòng ở `ROOM_ENDED_STATUSES` (`evaluating`, `pending_evaluation`, `finished`), `leave_room` chỉ xóa heartbeat. Trạng thái người chơi và phòng giữ nguyên, nên trận vẫn có trong lịch sử và người rời vẫn được chấm.
  - `toggle_ready` và `update_room_settings` khóa dòng phòng. `kick_player` đã khóa từ trước.
- **File:** `backend/app/api/rooms/services.py`.

### P5. Chặn spam OTP và chiếm tài khoản chưa xác minh — sửa BUG-07, BUG-24 — ✅ Đã làm
- **Đã chốt:**
  - Khi đang trong cooldown, `register` trả 429 giống `resend_otp`, không đổi mật khẩu và không tạo OTP.
  - Mỗi email nhận tối đa 5 OTP mỗi giờ. Đăng ký (`register` + `resend_otp`) và quên mật khẩu được đếm riêng.
  - Xử lý BUG-24 (pre-hijacking) bằng cách bắt xác minh OTP kèm mật khẩu.
- **Đã làm:**
  - `AuthService._start_otp_issue` gom phần kiểm tra cooldown, giới hạn số OTP (`increment_otp_issue_count`, key `otp_issues:{purpose}:{email}`) và việc bắt đầu cooldown mới. Hàm này được dùng ở `register`, `resend_otp` và `forgot_password`.
  - Config mới: `otp_max_issues_per_window = 5` và `otp_issue_window_seconds = 3600`.
  - `VerifyOtpRequest` nhận thêm `password`. `verify_otp` chạy trong lock `lock:register:{email}` và kiểm tra mật khẩu sau khi OTP đúng. Nếu mật khẩu không khớp, hàm xóa OTP và trả 400 `REGISTER_PASSWORD_MISMATCH_MESSAGE`.
  - Frontend: `useRegister` trả về `PendingRegistration {email, password}`. `App` giữ object này trong state rồi truyền vào `OtpVerificationModal` → `useOtpVerification`. Mật khẩu chỉ nằm trong bộ nhớ, không ghi vào storage.
- **File:** `backend/app/api/auth/services.py`, `backend/app/core/redis.py`, `backend/app/core/config.py`, `backend/app/schemas/auth.py`, `frontend/src/App.tsx`, `frontend/src/features/auth/{types/index.ts,hooks/useRegister.ts,hooks/useOtpVerification.ts,components/OtpVerificationModal.tsx}`.

---

## Đợt 2 — Frontend ổn định

### P6. Xử lý phiên hết hạn — sửa BUG-05 — ✅ Đã xử lý
- **Kết quả:**
  - `apiClient` chỉ coi là hết phiên khi `/auth/refresh` trả 401 hoặc 403. Khi đó nó xóa token, xóa user và phát sự kiện `auth:expired`.
  - Mất mạng, timeout hay lỗi 5xx khi refresh chỉ làm request đó lỗi, phiên được giữ nguyên.
  - Khi đang có `currentUser`, `App` lắng nghe `auth:expired`, gọi `resetSession` (dùng chung với `handleLogout`) và hiện banner vàng "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." trên form đăng nhập. Banner tự tắt sau 3 giây (dùng `useAutoDismissNotice`, nay nhận thêm tham số thời gian).
- **Đề xuất:**
  - Khi refresh thất bại, `apiClient` phát một sự kiện `auth:expired`.
  - `App` lắng nghe sự kiện này, chạy reset state giống `handleLogout`, rồi chuyển về màn đăng nhập kèm thông báo.
- **File:** `frontend/src/lib/apiClient.ts`, `frontend/src/App.tsx`.

### P7. Ổn định callback của BattlePage và UpgradeProModal — sửa BUG-06, BUG-08 — ✅ Đã xử lý
- **Kết quả:**
  - BattlePage: xóa prop `onBattleFinished` (App chỉ truyền hàm rỗng), cùng 3 chỗ gọi và 3 chỗ nằm trong deps. Effect tải đề và vòng poll không còn chạy lại khi App render lại.
  - UpgradeProModal: callback `onUpgradeSuccess` được giữ trong ref và bỏ khỏi deps. Khi đơn `completed`, modal dừng poll, chuyển sang bước 4, đổi badge thành "Đã kích hoạt PRO" màu xanh kèm câu xác nhận, và gọi `onUpgradeSuccess` đúng một lần.
- **Đề xuất:**
  - Bọc `onBattleFinished` và `onUpgradeSuccess` trong `useCallback` ở `App`, hoặc giữ chúng trong ref ở component con để không nằm trong deps.
  - `UpgradeProModal`: khi đơn `completed` thì dừng poll và chuyển sang bước thành công.
- **File:** `frontend/src/App.tsx`, `BattlePage.tsx`, `UpgradeProModal.tsx`.

### P8. ErrorBoundary — sửa BUG-10 — ✅ Đã xử lý
- **Kết quả:** thêm `components/ui/AppErrorBoundary.tsx` bọc toàn bộ app trong `main.tsx`. Khi một component lỗi lúc render, toàn màn hình hiện thẻ "Đã xảy ra lỗi hiển thị" kèm nút "Tải lại trang". Lỗi vẫn được React 19 ghi ra console qua `onCaughtError` mặc định.
- **Đề xuất:** thêm một ErrorBoundary cấp gốc, có thông báo và nút tải lại trang.
- **Cần chốt:** cách hiển thị khi lỗi. Đây là UI cho trạng thái lỗi nên cần người dùng duyệt theo quy định fallback.
- **File:** `frontend/src/main.tsx`, component mới.

### P9. Hoàn quota khi request bị hủy — sửa BUG-11 — ✅ Đã xử lý trong P2
- **Kết quả:** request chỉ còn bước giữ quota rồi submit task. `submit_ai_task` và `submit_draft_feedback` hoàn lại quota trong khối `except BaseException`. Runner hoàn lại quota cả khi job bị hủy.
- **Đề xuất:** đổi các khối hoàn quota sang `try/finally` dùng cờ `succeeded`, để vẫn hoàn quota khi gặp `CancelledError`.
- **File:** `backend/app/api/exams/exams.py`, `backend/app/api/rooms/services.py`, `backend/app/api/learn_writing/services.py`.

---

## Đợt 3 — Hạ tầng

### P10. Header bảo mật nginx — sửa BUG-09, BUG-23 — ✅ Đã xử lý
- **Kết quả:**
  - Header bảo mật chuyển vào `nginx/snippets/engbattle-security-headers.conf`, được `include` ở cấp server và trong `/assets/`, location file tĩnh và `/`.
  - Thêm `Content-Security-Policy-Report-Only` với các nguồn: Google GIS (`gsi/client`, `gsi/style`, `gsi/`), Google Fonts, Cloudinary (`res.cloudinary.com`, `api.cloudinary.com`), VietQR (`img.vietqr.io`, `data:`).
  - `backend/Dockerfile` đặt `FORWARDED_ALLOW_IPS="*"`. Port backend chỉ bind `127.0.0.1:8080`.
  - `nginx/README.md` thêm bước copy snippet và cách chuyển CSP sang chế độ chặn.
- **Việc còn lại:** sau khi kiểm tra không có vi phạm CSP trên production, đổi header sang `Content-Security-Policy`.
- **Đề xuất:**
  - Đưa các header bảo mật vào một snippet và `include` vào mọi `location` có `add_header`.
  - Thêm Content-Security-Policy, cần chốt danh sách nguồn: Google GIS, Cloudinary, VietQR.
  - Thêm `--forwarded-allow-ips` cho Uvicorn.
- **File:** `nginx/engbattle.site.conf`, `backend/Dockerfile`.

### P11. Backup an toàn — sửa BUG-14 — ✅ Đã xử lý
- **Đã chốt:**
  - Mã hóa bằng rclone crypt: remote `gdrive-crypt` bọc `gdrive:engbattle-backups`. Chưa có bản backup nào nên không cần chuyển đổi.
  - Script bắt buộc `RCLONE_REMOTE` là remote kiểu `crypt`.
  - `.env` (có `SETTINGS_ENCRYPTION_KEY`) và mật khẩu crypt: người vận hành tự lưu bằng tay. Script không backup `.env`.
- **Kết quả:**
  - `backup_postgres.sh` đọc kiểu remote bằng `rclone listremotes --long` trước khi dump. Nếu remote chưa được cấu hình hoặc có kiểu khác `crypt`, script báo `ERROR` và thoát với mã 1.
  - `backup.env.example`: `RCLONE_REMOTE=gdrive-crypt:`.
  - `backup/README.md`: thêm mục tạo remote crypt, mục cất giữ khóa ngoài VPS, kiểm tra bằng `rclone cryptcheck`, và khôi phục trên VPS mới.
  - `deploy/VPS_SETUP.md`: trỏ tới mục cất giữ khóa.
- **Đề xuất:**
  - Mã hóa bản dump bằng `gpg` hoặc rclone `crypt` trước khi upload.
  - Ghi vào tài liệu yêu cầu lưu `.env` (có `SETTINGS_ENCRYPTION_KEY`) ở nơi an toàn riêng.
- **File:** `backup/backup_postgres.sh`, `backup/backup.env.example`, `backup/README.md`, `deploy/VPS_SETUP.md`.

### P12. Tài liệu VPS — sửa BUG-15, BUG-16, BUG-22 — ✅ Đã xử lý
- **Đã chốt:**
  - Certbot: `--deploy-hook "systemctl reload nginx"` gắn riêng cho chứng chỉ engbattle.site, không dùng thư mục hook chung.
  - Không dùng Cloudflare: bỏ hướng dẫn bật proxy, ghi rõ DNS trỏ thẳng về VPS. Không sửa nginx conf.
  - Migration: chỉ thêm `-e RUN_MIGRATIONS=false` vào lệnh seed, không đổi `entrypoint.sh`.
- **Kết quả:**
  - `deploy/VPS_SETUP.md`:
    - Bước 0: bỏ hướng dẫn Cloudflare, thêm cảnh báo về proxy/CDN và `real_ip`.
    - Bước 6: `C` có thêm `-e RUN_MIGRATIONS=false`.
    - Bước 8: `certonly` kèm `--deploy-hook`; 8.3 copy thêm snippet header bảo mật (sót từ P10); 8.4 kiểm tra `renew_hook` trong file renewal, kèm ghi chú về `--run-deploy-hooks` (certbot ≥ 2.6) và `reconfigure` (≥ 2.3). Bỏ hướng dẫn proxy Cloudflare.
  - `nginx/README.md`: bỏ hướng dẫn Cloudflare, thêm cùng cảnh báo; mục gia hạn chứng chỉ giải thích việc reload và cách thêm hook.
- **Đề xuất:**
  - Thêm deploy hook cho certbot để reload nginx.
  - Thêm `real_ip` cho Cloudflare. Nếu không dùng proxy Cloudflare thì ghi rõ trong tài liệu.
  - Thêm `-e RUN_MIGRATIONS=false` vào các lệnh `docker compose run`.
- **File:** `deploy/VPS_SETUP.md`, `nginx/engbattle.site.conf`.

### P13. Redis — sửa BUG-20 — ✅ Đã xử lý
- **Đã chốt:**
  - Giữ `maxmemory 128mb` và `noeviction`: dữ liệu thực tế chỉ vài MB; evict có thể xóa job đang chờ, refresh token và lock.
  - Không tách DB Redis cho limiter: `maxmemory` áp dụng cho cả instance nên tách DB không giảm rủi ro.
  - `keep_result` không cần sửa: `WorkerSettings.keep_result = 0` và `cron()` của arq 0.28 mặc định `keep_result=0`, nên kết quả job không được lưu.
- **Kết quả:**
  - `docker-compose.prod.yml`: `maxmemory` và `mem_limit` của Redis đọc từ `REDIS_MAXMEMORY` (mặc định `128mb`) và `REDIS_MEM_LIMIT` (mặc định `192m`).
  - `.env.prod.example`: thêm hai biến trên.
  - `deploy/VPS_SETUP.md`: thêm mục "Theo dõi bộ nhớ Redis" (lệnh kiểm tra, ngưỡng 70%, cách tăng giới hạn).
- **Đề xuất:**
  - Tăng giới hạn bộ nhớ.
  - Đặt `keep_result` hoặc TTL cho kết quả ARQ.
  - Cân nhắc tách DB Redis riêng cho limiter.
- **File:** `docker-compose.prod.yml`, `backend/app/worker.py`.

---

## Đợt 4 — Dọn dẹp

### P14. Lint, code splitting, config chết — sửa BUG-17, BUG-18, BUG-19 — ✅ Đã xử lý
- **Kết quả:**
  - Lint: `npm run lint` sạch (trước là 8 lỗi, 2 cảnh báo).
    - `App.tsx`: guard admin và mở hồ sơ bắt buộc chuyển sang điều chỉnh state lúc render; đổi URL `/admin` được tách vào effect riêng. Effect khôi phục phòng và effect tải quota dùng các giá trị dẫn xuất làm deps; nhánh `setQuotas(null)` bị bỏ vì `resetSession` đã làm.
    - `BattlePage`: lần poll đầu chạy qua `setTimeout(pollProgress, 0)` và được dọn trong cleanup.
    - `FindRoomModal`: tách dialog con, mount mới mỗi lần mở thay cho effect reset state.
    - `RoomExitConfirmModal`: chọn nội dung bằng một biểu thức `const`, bỏ các giá trị mặc định không dùng.
  - Code splitting: `React.lazy` cho `AdminDashboardPage`, `BattlePage`, `BattleHistoryPage`, `LearnWritingPage`, `MockWritingPage`, kèm `Suspense` hiện `PageLoadingSpinner`. Chunk chính giảm từ 843 kB xuống 474 kB.
  - `vite.config.ts` dừng dev server và build khi thiếu `VITE_API_URL`; `apiClient` bỏ fallback localhost. Đã xóa `src/config/env.ts`.
- **Đề xuất:**
  - Sửa 8 lỗi lint.
  - Dùng `React.lazy` cho các trang admin, mock-writing, learn-writing và battle.
  - Bỏ fallback localhost: báo lỗi khi thiếu `VITE_API_URL`.
  - Xóa `config/env.ts`.

### P15. Thu hồi token sau khi đặt lại mật khẩu — sửa BUG-21 — ✅ Đã xử lý
- **Đã chốt:**
  - Dùng `users.token_version` (số nguyên), không dùng `password_changed_at`.
  - Token không có claim `ver` (cấp trước khi deploy) bị từ chối, không có fallback.
  - Chỉ `reset_password` tăng `token_version`.
- **Kết quả:**
  - Migration `c1d2e3f4a5b6`: thêm cột `users.token_version INT NOT NULL DEFAULT 0`.
  - `create_access_token` và `create_refresh_token` nhận thêm `token_version`, ghi vào claim `ver`. Hàm mới `is_token_version_current` kiểm tra claim này.
  - `get_current_user` và `/auth/refresh` trả 401 `SESSION_REVOKED_MESSAGE` khi `ver` thiếu hoặc khác DB. Điều này cũng chặn refresh token được lưu trong lúc `revoke_all_user_refresh_tokens` đang chạy.
  - `reset_password` tăng `token_version` trong cùng commit với mật khẩu mới.
- **Đề xuất:**
  - Lưu `password_changed_at` (hoặc `token_version`) trên user.
  - `get_current_user` từ chối mọi token phát hành trước thời điểm đó.
- **Ghi chú:** cần migration.

### P16. Không lưu object user vào storage — sửa BUG-25 — ❎ Không làm
- **Kết luận:** BUG-25 không phải lỗi chức năng.
  - `access_token` vẫn nằm trong storage, nên bỏ object `user` không giảm rủi ro XSS: có token là gọi được `/me`.
  - Đổi `role` trong storage chỉ đổi giao diện; API admin kiểm tra bằng `require_admin()`.
  - Đổi lại phải chờ thêm một request mỗi lần tải trang. Giữ nguyên cách lưu hiện tại.
- **Đề xuất:**
  - Chỉ giữ `currentUser` trong bộ nhớ React. Storage chỉ còn `access_token`.
  - Khi tải trang mà có token, gọi `/me` để lấy user. Trong lúc chờ, hiện spinner toàn màn hình.
  - Bỏ `getStoredUser` và các lệnh `setItem("user", ...)`.
- **Đánh đổi:** mỗi lần tải lại trang phải chờ thêm một request trước khi giao diện hiện ra.
- **File:** `useLogin.ts`, `useGoogleAuth.ts`, `useOtpVerification.ts`, `App.tsx`.

---

## Đợt 5 — Rà soát lần 2 (BUG-26 → BUG-34)

### P17. Worker nhả kết nối DB trước khi gọi AI — sửa BUG-26 — ✅ Đã xử lý
- **Đã chốt:** giữ `worker_max_jobs = 20`; mỗi job chỉ mượn kết nối trong lúc đọc/ghi.
- **Kết quả:** `BattleService.run_evaluation` commit ngay trước `evaluate_room_submission`; `WritingGradingService._grade_answers` commit ngay trước `_fetch_images` và lượt chấm AI.
### P18. Chặn đốt chi phí qua `topic` — sửa BUG-27 — ✅ Đã xử lý
- **Đã chốt:**
  - `topic` của `POST /rooms` tối đa 150 ký tự, khớp ô nhập trên frontend.
  - AI từ chối chủ đề thì không hoàn quota; lỗi kỹ thuật vẫn hoàn như cũ.
  - `topic` do AI trả về bị ràng buộc tối đa 50 ký tự trong schema; vượt quá thì coi là lỗi AI (hoàn quota). Gemini bỏ qua `maxLength` khi sinh output, nên ràng buộc được kiểm tra khi validate và ghi thêm vào prompt.
- **Kết quả:**
  - `core/constants.py`: `EXAM_TOPIC_MAX_LENGTH = 50`, `ROOM_TOPIC_MAX_LENGTH = 150`; dùng ở `Exam.topic`, `CreateExamRequest`, `ExamGenerationAIResponse.topic`, prompt tạo đề và `CreateRoomRequest.topic`.
  - `services/ai_tasks.py`: `AITaskChargedError` (lớp con của `HTTPException`); `run_ai_task` ghi task lỗi mà không hoàn quota và không gọi `handler.release`.
  - `RoomService.run_ai_room_creation` ném `AITaskChargedError` 422 khi chủ đề bị từ chối.
  - `FIELD_NAMES_VI` thêm `topic` → "Chủ đề".
  - Frontend `CreateRoomModal`: gọi `onQuotasChanged` cả khi tạo phòng AI lỗi.
### P19. Poll AI task bền hơn — sửa BUG-28 — ✅ Đã xử lý
- **Đã chốt:**
  - Rate limit poll tính theo `user.id`, mức 120/phút.
  - Lỗi poll tạm thời (mất mạng, timeout, 429, 5xx) được thử lại với backoff 2 → 4 → 8 → tối đa 15 giây, tới hết `AI_TASK_MAX_WAIT_MS`. Lỗi 4xx khác báo ngay.
  - Hủy poll khi unmount (`AbortSignal`) để sau, ghi ở mục ghi nhận mức nhẹ.
- **Kết quả:**
  - `core/limiter.py`: hàm mới `enforce_key_rate_limit(limit, scope, key)`; `enforce_rate_limit` gọi lại hàm này với IP.
  - `api/ai_tasks/router.py`: bỏ decorator theo IP, gọi `enforce_key_rate_limit` với `current_user.id` sau khi xác thực.
  - `rate_limit_ai_task_poll` = `120/minute`.
  - Frontend `lib/aiTask.ts`: `isTransientPollError` và backoff trong `waitForAITask`; hằng số `AI_TASK_POLL_MAX_BACKOFF_MS`.
### P20. Kiểm tra status participant ở ready/leave — sửa BUG-29 — ✅ Đã xử lý
- **Đã chốt:** người ở trạng thái `left`/`kicked`/`blocked` được xử lý như người ngoài phòng: `/ready` trả 403 "Bạn chưa tham gia phòng đấu này.", `/leave` trả thành công "Bạn không ở trong phòng này." và chỉ xóa heartbeat.
- **Kết quả:**
  - `rooms/services.py`: hằng số `ACTIVE_PARTICIPANT_STATUSES` (= `LOBBY_PARTICIPANT_STATUSES` + `PARTICIPANT_BATTLE_STATUSES`), thay cho hai bộ literal trong `leave_room`.
  - `toggle_ready` chỉ nhận participant ở `joined`/`ready`.
  - `leave_room` trả sớm khi participant không ở trạng thái hoạt động.
  - Người chơi đã `submitted` rời phòng đang đấu thì giữ nguyên `submitted_at`.
### P21. Giữ PRO vĩnh viễn khi duyệt đơn — sửa BUG-30 — ✅ Đã xử lý
- **Đã chốt:** chặn tạo đơn với user PRO vĩnh viễn; duyệt đơn cũ thì giữ `tier_expires_at = None`. Hoàn tiền (nếu cần) admin xử lý ngoài hệ thống.
- **Kết quả:**
  - `User.has_permanent_pro`: `tier == "pro"` và `tier_expires_at is None`.
  - `POST /payments/create-order` trả 409 "Tài khoản của bạn đã có PRO vĩnh viễn.".
  - `approve_payment_order` không đổi tier và hạn của user PRO vĩnh viễn; đơn vẫn chuyển `completed`.
### P22. Dọn AI task kẹt khi worker bị kill — sửa BUG-31 — ✅ Đã xử lý
- **Đã chốt:** `max_tries = 2` cho job AI task; lần chạy lại không gọi AI mà ghi lỗi và hoàn quota.
- **Kết quả:**
  - `worker.py`: `AI_TASK_JOB_MAX_TRIES = 2` cho `run_ai_task_job`. Arq chạy lại job khi worker bị kill (sau khi key in-progress hết hạn, khoảng 910 giây) hoặc khi job bị hủy lúc dừng worker.
  - `run_ai_task`: task `succeeded`/`failed` thì bỏ qua; task còn `running` thì ghi lỗi `AI_TASK_INTERRUPTED_MESSAGE`, hoàn quota và gọi `handler.release`, không chạy lại handler.
  - Timeout của job (`TimeoutError`) không được arq chạy lại, xử lý như cũ.
### P23. Chỉ xóa `active_room_code` khi phòng thực sự không còn — sửa BUG-32 — ✅ Đã xử lý
- **Đã chốt:** lỗi tạm thời thì giữ key và tự thử lại với backoff 2 → 4 → 8 → tối đa 15 giây, không thêm UI. Lỗi khác (403/404/410 và 4xx còn lại) xóa key như cũ.
- **Kết quả:**
  - `lib/httpErrors.ts`: `isTransientRequestError` (mất mạng, timeout, 429, 5xx), dùng chung cho `waitForAITask` và khôi phục phòng.
  - `features/rooms/constants/restore.ts`: `ROOM_RESTORE_RETRY_BASE_MS`, `ROOM_RESTORE_RETRY_MAX_MS`.
  - `App.tsx`: effect khôi phục phòng thử lại khi gặp lỗi tạm thời; cleanup hủy timer và bỏ qua response muộn khi user vào phòng khác hoặc đăng xuất.
### P24. Giữ task nhận xét bản nháp khi lỗi tạm thời — sửa BUG-33 — ✅ Đã xử lý
- **Đã chốt:** chỉ xóa key khi có kết quả cuối: task `succeeded`, task `failed`, hoặc lỗi API không tạm thời (404 task hết hạn, 403...). Giữ key khi lỗi tạm thời hoặc hết 11 phút chờ.
- **Kết quả:** `features/learn-writing/draftFeedbackTask.ts`:
  - `isFinalTaskError`: `AITaskFailedError` có `statusCode` (task lỗi) là kết quả cuối; `statusCode = null` (hết giờ chờ) và `isTransientRequestError` thì không.
  - `awaitDraftFeedbackTask` và `resumeDraftFeedbackTask` bỏ `finally` xóa key; xóa khi thành công hoặc khi `isFinalTaskError`.
### P25. Tự nộp mock writing khi tab bị ẩn — sửa BUG-34 — ✅ Đã xử lý
- **Đã chốt:** chỉ sửa frontend; giữ grace 30 giây.
- **Kết quả:** `MockWritingWorkspacePage.tsx`:
  - Thêm một `setTimeout` bắn đúng lúc deadline (cạnh `setInterval` 1 giây đang có).
  - Kiểm tra lại deadline khi tab hiện lại (`visibilitychange`) hoặc cửa sổ được focus.
  - Lần tự nộp gặp lỗi tạm thời (`isTransientRequestError`) được thử lại với backoff 2 → 4 → 8 → tối đa 15 giây, tới khi thành công hoặc server trả lỗi không tạm thời (409 khi quá grace). Timer thử lại bị hủy khi unmount.
  - Hằng số `MOCK_WRITING_AUTO_SUBMIT_RETRY_BASE_MS`, `MOCK_WRITING_AUTO_SUBMIT_RETRY_MAX_MS`.
- **Còn lại:** tab bị đóng băng hoàn toàn (mobile) quá grace vẫn thành `expired`; ghi ở mục ghi nhận mức nhẹ.

Mỗi mục chốt thiết kế trước khi làm.
