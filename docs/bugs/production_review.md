# Bugs — Rà soát production (2026-11-03)

Plan sửa: `docs/plans/production_review.md`.

Phạm vi rà soát: toàn bộ backend, frontend và cấu hình deploy (docker-compose, nginx, backup).
- **Đã xác nhận:** đã đọc lại code và thấy lỗi xảy ra đúng như mô tả.
- **Có thể xảy ra:** suy ra từ code, nhưng chưa tái hiện được.

---

## Mức nghiêm trọng

### BUG-01. Kết nối DB bị giữ trong suốt thời gian gọi Gemini — Đã xác nhận — ✅ Đã sửa (P1)
- **Vị trí:**
  - Cấu hình pool: `backend/app/core/database.py:6-13`, `backend/app/core/config.py:155-156`. Pool có 10 kết nối, cộng 5 kết nối overflow.
  - `backend/app/api/exams/exams.py:117-139`: tạo đề AI.
  - `backend/app/api/rooms/services.py:236-266`: tạo phòng có đề AI.
  - `backend/app/api/learn_writing/services.py:490-523`: nhận xét bản nháp.
  - `backend/app/api/learn_writing/router.py:287-296` → `backend/app/api/writing/attempt_services.py:100-111`: gợi ý đề.
  - `backend/app/api/writing/reveal_services.py:136-160`: viết lại và bài mẫu.
  - Hai endpoint admin: `/exams/generate` và `/prompts/ai-guide`.
- **Hiện trạng:**
  - Khi request bắt đầu gọi Gemini, session của request đã chạy query rồi (auth, `ensure_synced`, `get_raw_settings`, `expire_overdue_attempts`), nên một kết nối của pool vẫn bị giữ.
  - Một lần gọi Gemini tốn tối đa 90 giây và có thể được thử lại tới 3 lần.
- **Hậu quả:** chỉ cần khoảng 15 người dùng AI cùng lúc là pool hết kết nối. Mọi endpoint khác (đăng nhập, poll phòng, thanh toán) phải chờ rồi timeout, tức là site sập.
- **Phụ:**
  - Phần gợi ý đề không có lock. Nhiều request cùng gặp cache miss cho một đề sẽ gọi Gemini nhiều lần.
  - Chưa đặt `pool_timeout`.

### BUG-02. Phòng đã đấu xong bị chuyển sang "cancelled" khi người cuối cùng rời đi — Đã xác nhận — ✅ Đã sửa (P4)
- **Vị trí:** `backend/app/api/rooms/services.py:672-711` (`leave_room`, nhánh người chơi thường).
- **Hiện trạng:** khi phòng đang `evaluating`, `pending_evaluation` hoặc `finished`, người rời phòng vẫn bị đặt `left`. Nếu sau đó không còn ai active, `room.status = "cancelled"`.
- **Hậu quả:**
  - Chủ phòng rời trang kết quả, rồi người chơi còn lại cũng rời. Trận mất khỏi lịch sử và thống kê của cả hai, vì hai phần này chỉ đếm `finished`/`pending_evaluation`. `get_room_by_code` cũng trả 410 cho phòng này.
  - Người rời phòng khi trận đang `evaluating` sẽ không được chấm, vì `run_evaluation` chỉ chấm người ở trạng thái `submitted`/`in_battle`. Nếu tất cả cùng rời, phòng thành `finished` mà không có kết quả nào và `get_results` trả 503 mãi mãi.

### BUG-03. Job chấm battle bị hủy giữa chừng mà không ghi lỗi — Đã xác nhận — ✅ Đã sửa (P3)
- **Vị trí:** `backend/app/core/config.py:167-168` (`evaluation_job_timeout_seconds = 180`, `evaluation_lock_ttl_seconds = 200`), `backend/app/worker.py:162-167`, `backend/app/api/battles/services.py:494`.
- **Hiện trạng:**
  - Job chỉ được chạy 180 giây, ngắn hơn thời gian xấu nhất của một lần gọi AI (90 giây × tối đa 4 lần, cộng thời gian chờ giữa các lần thử).
  - Khi ARQ hủy job, lỗi `CancelledError` là `BaseException` nên lọt qua `except Exception` và không có lỗi nào được ghi lại.
- **Hậu quả:** người chơi thấy trạng thái "đang chấm" từ 6 đến 15 phút, sau đó phòng kẹt luôn ở `pending_evaluation`.

### BUG-04. Gọi AI đồng bộ lâu hơn timeout của nginx — Đã xác nhận — ✅ Đã sửa (P2)
- **Vị trí:** `nginx/engbattle.site.conf:117` (`proxy_read_timeout 120s`), `backend/app/ai/config.py:7`, `backend/app/core/config.py:172-174`.
- **Hiện trạng:** tính cả các lần thử lại, một lần gọi AI có thể kéo dài khoảng 6 phút, nhưng nginx cắt kết nối sau 120 giây.
- **Hậu quả:** người dùng nhận lỗi 504 trong khi backend vẫn chạy tiếp, vẫn lưu kết quả và trừ quota. Người dùng bấm lại thì mất thêm một lượt nữa.

### BUG-05. Frontend: phiên hết hạn nhưng giao diện vẫn như đang đăng nhập — Đã xác nhận — ✅ Đã sửa (P6)
- **Vị trí:** `frontend/src/lib/apiClient.ts:128-136`.
- **Hiện trạng:** khi `/auth/refresh` thất bại, interceptor xóa token khỏi storage nhưng không báo cho `App`. State `currentUser` vì vậy vẫn giữ nguyên.
- **Hậu quả:** các vòng poll (phòng chờ mỗi 2,5 giây, battle mỗi 3 giây) liên tục nhận 401 rồi gọi refresh, cũng thất bại. Nhiều chỗ bắt lỗi bằng `.catch(() => {})` nên người dùng không thấy thông báo nào và mọi thao tác đều hỏng.

### BUG-06. Frontend: BattlePage tải lại đề và đặt lại đồng hồ mỗi khi App render lại — Đã xác nhận — ✅ Đã sửa (P7)
- **Vị trí:** `frontend/src/App.tsx:557` (truyền `onBattleFinished={() => {...}}` dạng inline), `frontend/src/features/battles/components/BattlePage.tsx:173,259,346`.
- **Hiện trạng:** `onBattleFinished` là dependency của effect tải đề và của effect poll. Mỗi lần `App` render lại (mở dropdown avatar, focus lại cửa sổ, cập nhật quota) đều tạo một hàm mới và làm cả hai effect chạy lại.
- **Hậu quả:**
  - Gọi lại `getBattleExam`.
  - Đặt lại `sentenceStartTimeRef`, nên `time_spent_seconds` bị ghi sai.
  - Tính lại mốc `targetEndTimeRef`.
  - Có thể nhảy `currentIndex` sang câu khác trong lúc người dùng đang sửa câu.

### BUG-07. `/auth/register` bỏ qua cooldown OTP và đặt lại số lần nhập sai — Đã xác nhận — ✅ Đã sửa (P5)
- **Vị trí:** `backend/app/api/auth/services.py:102-160`.
- **Hiện trạng:** `register` có đặt `otp:cooldown` nhưng không kiểm tra nó, khác với `resend_otp`. Mỗi lần gọi với một email chưa xác minh, hàm sẽ:
  - ghi đè mật khẩu;
  - tạo OTP mới;
  - gọi `reset_otp_attempts`;
  - gửi email.
- **Giới hạn hiện có:** chỉ có rate limit theo IP, 5 lần/phút.
- **Hậu quả:**
  - Kẻ xấu spam email từ nhiều IP, làm hết quota SMTP Gmail trong ngày. Sau đó không ai nhận được OTP đăng ký hay OTP quên mật khẩu.
  - Kẻ xấu đăng ký trước bằng email của nạn nhân rồi đoán OTP không giới hạn: mỗi vòng đoán 5 lần, rồi đăng ký lại để số lần đoán được đặt về 0.

---

## Mức trung bình

### BUG-08. Thanh toán xong nhưng modal vẫn poll liên tục — Đã xác nhận — ✅ Đã sửa (P7)
- **Vị trí:** `frontend/src/features/subscription/components/UpgradeProModal.tsx:116-134`, `frontend/src/App.tsx:702`.
- **Hiện trạng:**
  - Effect poll phụ thuộc `onUpgradeSuccess`, mà prop này là hàm inline nên mỗi lần render lại là một hàm mới.
  - Khi đơn đã hoàn tất, modal gọi `onUpgradeSuccess`. Hàm này gọi `getMe`, App render lại, tạo hàm mới, và effect tạo interval mới.
- **Hậu quả:** cứ 5 giây lại gọi `getOrderStatus` và `getMe`, và modal không bao giờ chuyển sang màn hình thành công.

### BUG-09. Nginx không gửi header bảo mật cho trang HTML và file tĩnh — Đã xác nhận — ✅ Đã sửa (P10)
- **Vị trí:** `nginx/engbattle.site.conf:149,157,169-171`.
- **Hiện trạng:** các block `location` có `add_header` riêng sẽ không kế thừa các header khai báo ở cấp server (dòng 64-68). Vì vậy `index.html` không có HSTS, X-Frame-Options hay nosniff.
- **Hậu quả:** trang có thể bị nhúng iframe để tấn công clickjacking. Ngoài ra, trang hiện chưa có Content-Security-Policy.

### BUG-10. Frontend không có ErrorBoundary — Đã xác nhận — ✅ Đã sửa (P8)
- **Vị trí:** `frontend/src/main.tsx`.
- **Hậu quả:** chỉ cần một lỗi lúc render, ví dụ dữ liệu AI thiếu trường, là toàn bộ trang trắng.

### BUG-11. Quota bị trừ mà không được hoàn khi người dùng đóng tab — Có thể xảy ra — ✅ Đã sửa (P2)
- **Vị trí:** `backend/app/api/exams/exams.py:140`, `backend/app/api/rooms/services.py:267`, `backend/app/api/learn_writing/services.py:525`.
- **Hiện trạng:** quota chỉ được hoàn trong `except Exception`. Khi request bị hủy, lỗi phát sinh là `CancelledError` nên khối này không chạy.
- **Hậu quả:** quota tạo đề AI, quota nhận xét bản nháp và `hint_count` đều bị trừ, trong khi người dùng không nhận được kết quả.

### BUG-12. `leave_room` không khóa row — Có thể xảy ra — ✅ Đã sửa (P4)
- **Vị trí:** `backend/app/api/rooms/services.py:632`: gọi `get_room_by_code` không có `lock=True`. Các hàm `toggle_ready`, `kick_player` và `update_room_settings` cũng vậy.
- **Hậu quả:** khi một người rời phòng đúng lúc người kia nộp câu cuối, không bên nào kích hoạt chấm bài. Phòng nằm ở `in_progress` cho tới khi cron dọn dẹp chạy.

### BUG-13. Đề bị xóa giữa trận làm phòng kẹt — ❎ Không phải bug
- **Kết luận (P3):** `ExamService.delete_exam` khóa dòng đề bằng `FOR UPDATE` và trả 409 khi đề còn được phòng nào dùng. Khi tạo phòng, khóa ngoại tới đề cũng giữ khóa trên dòng đề. Vì vậy qua ứng dụng không thể xóa đề giữa trận; chỉ xóa thẳng trong DB mới gây ra tình huống này.
- **Vị trí:** `backend/app/api/battles/services.py:418-419`.
- **Hiện trạng:** `exam_id` dùng `ondelete=SET NULL`. Nếu admin xóa đề trong lúc đang đấu, `run_evaluation` thoát sớm và để phòng ở `evaluating`.
- **Hậu quả:** sau 3 lần thử lại, phòng kẹt vĩnh viễn ở `pending_evaluation`, trong khi giao diện vẫn báo "sẽ được chấm tự động".

### BUG-14. Backup không mã hóa và thiếu khóa giải mã — Đã xác nhận — ✅ Đã sửa (P11)
- **Vị trí:** `backup/backup_postgres.sh:62`.
- **Hiện trạng:** bản `pg_dump` chứa dữ liệu người dùng và password hash được đẩy thẳng lên Google Drive mà không mã hóa. `SETTINGS_ENCRYPTION_KEY` không được backup.
- **Hậu quả:**
  - Nếu tài khoản Google bị lộ, dữ liệu người dùng bị lộ theo.
  - Nếu mất VPS, bản backup khôi phục được nhưng không giải mã được Gemini key và VietQR key lưu trong DB.

### BUG-15. Certbot gia hạn chứng chỉ nhưng không reload nginx — Có thể xảy ra — ✅ Đã sửa (P12)
- **Vị trí:** `deploy/VPS_SETUP.md` (mục 8.2).
- **Hậu quả:** nginx tiếp tục dùng chứng chỉ cũ đang nạp trong bộ nhớ, nên khoảng ngày thứ 90 site báo chứng chỉ hết hạn.

### BUG-16. Rate limit sai khi bật proxy Cloudflare — Có thể xảy ra — ✅ Đã xử lý bằng tài liệu (P12): không dùng proxy
- **Vị trí:** `nginx/engbattle.site.conf:108`, `backend/app/core/limiter.py:13`, `deploy/VPS_SETUP.md:136`.
- **Hiện trạng:** nginx chưa có `set_real_ip_from` và `real_ip_header CF-Connecting-IP`, nên địa chỉ nhận được là IP của Cloudflare.
- **Hậu quả:** người dùng đi qua cùng một máy chủ Cloudflare dùng chung một bucket rate limit và bị trả 429 hàng loạt.

---

## Mức nhỏ

### BUG-17. `npm run lint` báo 8 lỗi — ✅ Đã sửa (P14)
- Lỗi `react-hooks/set-state-in-effect` ở `App.tsx:106`, `App.tsx:234`, `BattlePage.tsx:263` và `FindRoomModal.tsx:41`.
- Lỗi `no-useless-assignment` ở `RoomExitConfirmModal.tsx:37-40`.
- Cảnh báo `exhaustive-deps` ở `App.tsx:139` và `App.tsx:342`.

### BUG-18. Bundle 839 kB, chưa tách code — ✅ Đã sửa (P14)
- `App.tsx:21-32` import tĩnh toàn bộ các trang, kể cả trang admin.

### BUG-19. Fallback localhost và config chết ở frontend — ✅ Đã sửa (P14)
- `frontend/src/lib/apiClient.ts:3` fallback về `http://localhost:8080/api`.
- `frontend/src/config/env.ts` đọc `VITE_API_BASE_URL` nhưng không được dùng ở đâu.

### BUG-20. Redis giới hạn 128 MB với `noeviction` — ✅ Đã xử lý (P13): cấu hình qua `.env` và giám sát
- `docker-compose.prod.yml:44`: khi Redis đầy, rate limit và hàng đợi job đều trả 500.

### BUG-21. Access token cũ vẫn dùng được sau khi đặt lại mật khẩu — ✅ Đã sửa (P15)
- `backend/app/api/auth/services.py:697-702`: token vẫn hợp lệ thêm tối đa 30 phút.

### BUG-22. Lệnh `docker compose run` chạy migration — ✅ Đã sửa (P12)
- `deploy/VPS_SETUP.md:87-93` cùng `backend/entrypoint.sh:30`: `RUN_MIGRATIONS` mặc định là `true`. Chạy script seed trong lúc deploy có thể dẫn tới 2 lần `alembic upgrade` chạy song song.

### BUG-23. Uvicorn không tin header forwarded từ nginx — ✅ Đã sửa (P10)
- `backend/Dockerfile:35`: nginx kết nối qua bridge gateway của Docker (172.x), nhưng Uvicorn chỉ tin forwarded header từ `127.0.0.1`. Các redirect do app tạo ra vì vậy có thể dùng `http://`.

### BUG-24. Chiếm tài khoản chưa xác minh bằng cách đăng ký lại (account pre-hijacking) — Đã xác nhận — ✅ Đã sửa (P5)
- **Vị trí:** `backend/app/api/auth/services.py` (`register`, `verify_otp`).
- **Hiện trạng:**
  - `register` ghi đè mật khẩu của tài khoản chưa xác minh mà không cần chứng minh gì.
  - `verify_otp` chỉ kiểm tra email và OTP.
- **Hậu quả:**
  - Kẻ xấu đăng ký lại email của nạn nhân bằng mật khẩu của hắn, trong lúc nạn nhân đang chờ OTP.
  - Nạn nhân nhập mã mới nhất, tài khoản được kích hoạt với mật khẩu của kẻ xấu, và kẻ xấu đăng nhập được.
- **Tham khảo:** CVE-2026-67327 (Better Auth) và nghiên cứu "account pre-hijacking" của MSRC (2022).

### BUG-25. Thông tin cá nhân của user nằm lại trong localStorage — Đã xác nhận — ❎ Chấp nhận, không sửa (P16)
- **Vị trí:**
  - `frontend/src/features/auth/hooks/useLogin.ts:29-33`
  - `frontend/src/features/auth/hooks/useGoogleAuth.ts:109-110`
  - `frontend/src/features/auth/hooks/useOtpVerification.ts:40-41`
  - `frontend/src/App.tsx` (`getStoredUser`, `refreshCurrentUser`)
- **Hiện trạng:** sau khi đăng nhập, toàn bộ object `user` được ghi vào localStorage hoặc sessionStorage, kèm `access_token`. Object này gồm id, email, tên, giới tính, ngày sinh, avatar, role và tier.
- **Hậu quả:**
  - Trên máy dùng chung, người sau mở DevTools là đọc được thông tin cá nhân nếu người trước không đăng xuất.
  - Nếu trang bị XSS, script lạ đọc được các thông tin này.
  - Sửa `role` trong storage chỉ làm đổi giao diện, vì API admin đều kiểm tra quyền bằng `require_admin()`.
- **Liên quan:** `access_token` nằm trong storage là rủi ro lớn hơn khi bị XSS. Phần này được giảm thiểu bằng CSP ở P10.

---

## Đã kiểm tra và ổn
- **Phân quyền:**
  - Mọi router đều có `get_current_user` hoặc `require_admin()`.
  - Writing, battle, phòng và đơn thanh toán đều kiểm tra quyền sở hữu.
- **JWT:** kiểm tra đúng loại token, refresh token được xoay vòng và phát hiện bị dùng lại, reset token chỉ dùng được một lần.
- **Google sign-in:** xác minh đúng client ID và `email_verified`.
- **Refresh cookie:** đặt `HttpOnly`, `SameSite=Lax` và `Secure` ở production.
- **Duyệt thanh toán:** khóa row cả đơn và user nên không cộng hai lần.
- **Không có lỗ hổng injection:**
  - Không có SQL injection.
  - Không có `dangerouslySetInnerHTML`.
  - Không có SSRF: URL ảnh được giới hạn theo regex thư mục Cloudinary.
- **Cấu hình và secret:**
  - Production từ chối khởi động khi còn secret mặc định.
  - Secret trong DB được mã hóa Fernet.
  - Git chỉ chứa các file `.env*.example`.
- **Container:**
  - Postgres và Redis không mở cổng ra ngoài.
  - Container chạy bằng user không phải root.
  - Có `restart: unless-stopped`.
- **Migration:** Alembic chỉ có một head. Quota Lua chạy nguyên tử, ngày được tính theo giờ Việt Nam.
