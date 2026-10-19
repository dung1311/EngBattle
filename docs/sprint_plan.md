# KẾ HOẠCH DỰ ÁN ENGBATTLE (SPRINT PLAN PRODUCTION-GRADE 12 NGÀY)

**Thời lượng:** 2 tiếng/ngày · **Tổng thời gian:** 24 giờ  
**Tiêu chuẩn chất lượng:** **Production-Ready** (Không dùng shortcut, không mock tạm bợ, kiến trúc sẵn sàng scale và deploy lên VPS).  
**Tech Stack:**
* **Frontend:** React 18+, Vite, TypeScript, TailwindCSS, Axios Interceptors, React Error Boundary, Lucide Icons.
* **Backend:** FastAPI (Python 3.11+), Uvicorn (Multi-workers ready), Pydantic v2 Settings, SQLAlchemy 2.0 (Async Engine), Alembic Migrations, Tenacity (Retry & Resilience).
* **Data & Cache:** PostgreSQL 16 (Connection Pooling), Redis 7 (Pub/Sub & Ticket Caching).
* **AI Service:** Google Gemini API / OpenAI API với Structured Output JSON.
* **DevOps:** Docker, Docker Compose, Nginx Reverse Proxy, SSL/TLS.
* **Vai trò:** Bạn = Software Engineer (Developer) · Antigravity = Technical Lead / Senior Pair Programmer.

---

## 📅 TỔNG QUAN LỘ TRÌNH 12 NGÀY

| Giai đoạn | Ngày | Nội dung chính | Kết quả đạt chuẩn Production |
| :--- | :--- | :--- | :--- |
| **P1: Setup & Data Foundation** | Ngày 1 | Monorepo, Docker Compose (Postgres + Redis), Pydantic Settings | Môi trường dev container hóa, Backend kết nối Postgres + Redis |
| | Ngày 2 | PostgreSQL Models, Alembic Migrations & Rate-Limited Auth | Migration database versioned, JWT Auth + Ticket Endpoint, Rate Limit |
| | Ngày 3 | UI Auth (Figma #3:5252, #3:5339) + Axios Global Interceptors | Zod form validation, Axios tự bắt lỗi 401, lưu token an toàn |
| **P2: Rooms & Matchmaking** | Ngày 4 | Room API với Atomic Transactions & Alembic Seed Data | Mã hóa mật khẩu phòng, mã PIN duy nhất, seed data bài văn Đà Lạt |
| | Ngày 5 | UI Lobby & Modal Tạo/Vào phòng + Xử lý lỗi tập trung | Quản lý state phòng, modal nhập PIN, xử lý lỗi phòng đầy/sai pass |
| **P3: Distributed Real-time** | Ngày 6 | Redis Pub/Sub WebSocket Hub & Ticket-Based Handshake | Scale đa worker không mất socket, xác thực bằng Ticket tạm thời |
| | Ngày 7 | UI Phòng chờ (Figma #3:3981) + Heartbeat & Auto-Reconnect | Socket tự phục hồi mạng chập chờn, Ping/Pong 25s, đồng bộ Ready |
| **P4: Battle Engine** | Ngày 8 | UI Sàn đấu (Figma #3:4138) + Local Draft Persistence | Ngữ cảnh toàn bài, highlight câu, Ctrl+Enter, tự lưu draft chống F5 |
| | Ngày 9 | Server-Authoritative Match Engine & Idempotent Submit | Đồng hồ chuẩn server, nộp bài khử trùng lặp (idempotent), sync tiến độ |
| **P5: Resilient AI Grading** | Ngày 10 | AI Grader Service (Tenacity Retry + Pydantic Validation) | Tự thử lại khi AI nghẽn mạng (Exponential Backoff), Schema JSON chặt |
| | Ngày 11 | UI Kết quả (Figma #3:4284) + React Error Boundary & Diff | Thang đo 4 tiêu chí, Diff highlight câu, bọc Error Boundary chống crash |
| **P6: Deploy Readiness** | Ngày 12 | Multi-stage Dockerfiles, Automated Tests & VPS Deployment | Dockerfile tối ưu dung lượng, test integration, script deploy VPS 1-core |

---

## 📌 CHI TIẾT TỪNG NGÀY LÀM VIỆC (2 TIẾNG / NGÀY)

---

### NGÀY 1: KHỞI TẠO NỀN TẢNG CONTAINER HÓA (DOCKER & SCAFFOLDING)
**Mục tiêu Production:** Thiết lập môi trường phát triển nhất quán bằng Docker Compose gồm PostgreSQL 16 và Redis 7; cấu hình Backend FastAPI với Pydantic `BaseSettings` nghiêm ngặt và Frontend React Vite TypeScript.

#### 1.1. Thời gian biểu (120 phút)
* **00 - 35m:** Viết file `docker-compose.dev.yml` khởi chạy PostgreSQL 16 (cổng `5432`) và Redis 7 (cổng `6379`). Kiểm tra kết nối.
* **35 - 75m:** Khởi tạo Backend FastAPI, thiết lập `app/core/config.py` dùng `pydantic-settings` (validate `DATABASE_URL`, `REDIS_URL`, `SECRET_KEY`), cấu hình CORS Middleware và Structured Logging.
* **75 - 110m:** Khởi tạo Frontend React Vite TypeScript, cài đặt TailwindCSS, `lucide-react`, cấu hình file `.env.example`.
* **110 - 120m:** Viết script khởi động tiện lợi `start-dev.sh` và kiểm tra toàn diện.

#### 1.2. Kỹ thuật chi tiết
* **File `docker-compose.dev.yml`:**
  ```yaml
  version: '3.8'
  services:
    postgres:
      image: postgres:16-alpine
      environment:
        POSTGRES_USER: engbattle
        POSTGRES_PASSWORD: engbattle_secret
        POSTGRES_DB: engbattle_dev
      ports:
        - "5432:5432"
      volumes:
        - pgdata:/var/lib/postgresql/data
    redis:
      image: redis:7-alpine
      ports:
        - "6379:6379"
  volumes:
    pgdata:
  ```
* **Definition of Done (DoD):**
  - Chạy `docker compose -f docker-compose.dev.yml up -d` $\rightarrow$ Postgres và Redis healthy.
  - Chạy backend $\rightarrow$ In log JSON chuẩn, kết nối thành công tới Postgres và Redis qua biến môi trường.
  - Endpoint `GET /api/health` trả về trạng thái hoạt động của cả DB và Redis.

---

### NGÀY 2: POSTGRESQL ASYNC, ALEMBIC & SECURE AUTH BACKEND
**Mục tiêu Production:** Xây dựng tầng truy cập dữ liệu bất đồng bộ với SQLAlchemy 2.0 Async Engine + Connection Pool; khởi tạo hệ thống quản lý migration bằng Alembic; xây dựng API Auth có Rate Limiting và Ticket-based WS Auth.

#### 2.1. Thời gian biểu (120 phút)
* **00 - 40m:** Cấu hình SQLAlchemy `AsyncSession` (`asyncpg`, `pool_size=10`, `max_overflow=5`). Khởi tạo Alembic (`alembic init -t async migrations`) và viết migration đầu tiên: `001_create_users_table`.
* **40 - 80m:** Xây dựng module bảo mật (`app/core/security.py`): Bcrypt password hashing (`rounds=12`), sinh JWT access token có thời hạn.
* **80 - 120m:** Viết các endpoints kèm Rate Limiting (`slowapi`):
  1. `POST /api/auth/register` (Tối đa 5 lượt/phút/IP)
  2. `POST /api/auth/login` (Tối đa 10 lượt/phút/IP)
  3. `GET /api/auth/me` (Protected Bearer Token)
  4. `POST /api/auth/ws-ticket` (Tạo vé dùng 1 lần lưu trong Redis với TTL = 30s)

#### 2.2. Kỹ thuật chi tiết
* **Ticket Generation Flow (Chuẩn bảo mật WebSocket):**
  ```python
  @router.post("/ws-ticket")
  async def get_ws_ticket(current_user: User = Depends(get_current_user), redis: Redis = Depends(get_redis)):
      ticket = secrets.token_urlsafe(32)
      await redis.setex(f"ws_ticket:{ticket}", 30, str(current_user.id))
      return {"ticket": ticket, "expires_in": 30}
  ```
* **Definition of Done (DoD):**
  - Chạy `alembic upgrade head` tạo bảng `users` trong PostgreSQL.
  - Thử gửi 15 request login liên tiếp $\rightarrow$ Request thứ 11 trả về mã lỗi `429 Too Many Requests`.
  - Gọi `/api/auth/ws-ticket` $\rightarrow$ Kiểm tra Redis có key `ws_ticket:...` tự động biến mất sau 30 giây.

---

### NGÀY 3: GIAO DIỆN AUTH THEO FIGMA & AXIOS INTERCEPTORS
**Mục tiêu Production:** Hiện thực hóa màn hình Đăng nhập/Đăng ký theo Figma (#3:5252, #3:5339) với Zod Schema Validation, Axios Global Interceptors tự động đính kèm Token và xử lý logout khi nhận mã 401.

#### 3.1. Thời gian biểu (120 phút)
* **00 - 40m:** Thiết lập Axios client (`src/api/client.ts`): Request interceptor tự chèn header `Authorization`, Response interceptor tự bắt mã lỗi `401` để xóa `localStorage` và chuyển về `/login`.
* **40 - 80m:** Dựng Form Đăng nhập & Đăng ký sử dụng `react-hook-form` kết hợp `@hookform/resolvers/zod` để validate chặt chẽ (email chuẩn, mật khẩu $\ge$ 6 ký tự).
* **80 - 120m:** Dựng thẻ minh họa cặp câu song ngữ theo Figma, tích hợp thông báo Toast (thành công/thất bại) và bọc các route trong `ProtectedRoute`.

#### 3.2. Kỹ thuật chi tiết
* **Zod Schema:**
  ```typescript
  export const loginSchema = z.object({
    username: z.string().min(3, "Tên đăng nhập tối thiểu 3 ký tự"),
    password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự"),
  });
  ```
* **Definition of Done (DoD):**
  - Form báo lỗi đỏ trực tiếp khi nhập sai định dạng mà không cần chờ gửi lên server.
  - Đăng ký tài khoản mới $\rightarrow$ Chuyển trang mượt mà $\rightarrow$ Thử sửa hỏng token trong `localStorage` rồi F5 $\rightarrow$ Tự động bị đá về trang Đăng nhập.

---

### NGÀY 4: ROOM MANAGEMENT VỚI ATOMIC TRANSACTIONS & SEED DATA
**Mục tiêu Production:** Xây dựng quản lý phòng đấu với giao dịch nguyên tử (Atomic Database Transactions), mã hóa mật khẩu phòng riêng tư, migration Alembic cho `rooms`, `sentences`, `stories`.

#### 4.1. Thời gian biểu (120 phút)
* **00 - 45m:** Viết Migration Alembic `002_create_rooms_and_stories`: Tạo bảng `stories`, `sentences`, `rooms`, `room_participants`.
* **45 - 85m:** Viết script Seeding nạp bài văn *"Một ngày ở Đà Lạt"* (10 câu) vào database thông qua AsyncSession.
* **85 - 120m:** Viết REST API tạo phòng và truy vấn:
  1. `POST /api/rooms` (Sinh mã PIN 6 số duy nhất bằng vòng lặp kiểm tra va chạm, mã hóa mật khẩu phòng nếu có).
  2. `GET /api/rooms/public` (Truy vấn danh sách phòng kèm đếm số lượng người tham gia thực tế qua SQL `COUNT`).
  3. `POST /api/rooms/verify-access` (Kiểm tra mã PIN & mật khẩu phòng).

#### 4.2. Kỹ thuật chi tiết
* **Atomic Transaction khi tham gia phòng:**
  Sử dụng `SELECT FOR UPDATE` hoặc check atomic để đảm bảo 2 người không thể cùng lúc chiếm slot cuối cùng của 1 phòng (Race Condition prevention).
* **Definition of Done (DoD):**
  - Chạy lệnh seed $\rightarrow$ Database có bài văn 10 câu Đà Lạt.
  - Tạo phòng riêng tư $\rightarrow$ Trường `password_hash` trong DB được băm Bcrypt, không lộ mật khẩu gốc.

---

### NGÀY 5: UI LOBBY & XỬ LÝ LỖI TẬP TRUNG (CENTRALIZED ERROR HANDLING)
**Mục tiêu Production:** Dựng giao diện Lobby (#3:3824, #3:5426) với quản lý trạng thái tải (Loading Skeleton), xử lý ngoại lệ tập trung (phòng đầy, sai mật khẩu, mất mạng) và UI chuẩn Figma.

#### 5.1. Thời gian biểu (120 phút)
* **00 - 40m:** Dựng Dashboard Header với User Profile (`Minh Anh`, avatar `MA`, menu dropdown) và Thanh tiến trình 4 bước (`01 Vào phòng` active).
* **40 - 80m:** Dựng Thẻ Tạo phòng (chọn số câu: 3, 5, 8, 10; toggle mật khẩu) và Thẻ Tham gia phòng (nhập PIN, tự động viết hoa mã phòng).
* **80 - 120m:** Dựng Bảng phòng mở kèm Skeleton Loading khi đang fetch dữ liệu; Modal nhập mật khẩu khi click vào phòng riêng tư.

#### 5.2. Definition of Done (DoD):
  - Người dùng nhập sai mật khẩu phòng $\rightarrow$ Hiển thị thông báo lỗi cụ thể từ API trả về, không bị crash giao diện.
  - Giao diện khớp chính xác bảng màu `#2563EB`, bo góc `18px`, viền `#E5E7EB` của Figma.

---

### NGÀY 6: DISTRIBUTED REAL-TIME ENGINE VỚI REDIS PUB/SUB
**Mục tiêu Production:** Xây dựng WebSocket Hub trên FastAPI sử dụng **Redis Pub/Sub** để sẵn sàng scale ngang nhiều tiến trình (multi-workers); xác thực kết nối bằng Ticket an toàn.

#### 6.1. Thời gian biểu (120 phút)
* **00 - 45m:** Viết `RedisPubSubManager`: Quản lý việc subscribe vào kênh `room:{room_code}:events` và publish sự kiện tới tất cả các worker.
* **45 - 85m:** Xử lý xác thực Handshake WebSocket: Lấy `ticket` từ query parameter, đọc từ Redis để lấy `user_id`, sau đó xóa ticket ngay lập tức (Single-use verification). Nếu vé không tồn tại hoặc hết hạn $\rightarrow$ đóng kết nối với code `4001`.
* **85 - 120m:** Viết logic điều phối: `JOIN_ROOM`, `TOGGLE_READY`, `START_GAME` (bảo đảm chỉ chủ phòng mới được kích hoạt trận khi cả 2 đã sẵn sàng).

#### 6.2. Kỹ thuật chi tiết
* **Kiến trúc Redis Pub/Sub:**
  ```python
  # Khi một sự kiện xảy ra ở Worker A:
  await redis.publish(f"room:{room_code}:events", json.dumps({"event": "PLAYER_READY", "data": {...}}))
  # Mọi Worker (A, B, C) đang giữ kết nối của các người chơi trong phòng sẽ nhận được và forward về client tương ứng.
  ```
* **Definition of Done (DoD):**
  - Khởi động 2 Uvicorn workers độc lập: `uvicorn app.main:app --workers 2`.
  - Mở 2 client kết nối vào 2 worker khác nhau $\rightarrow$ Client 1 ấn Ready, Client 2 nhận được sự kiện ngay lập tức qua Redis.

---

### NGÀY 7: UI PHÒNG CHỜ REALTIME, HEARTBEAT & TỰ ĐỘNG RECONNECT
**Mục tiêu Production:** Dựng giao diện Phòng chờ (#3:3981); xây dựng Custom Hook `useRoomSocket` chuẩn Production với cơ chế **Ping/Pong Heartbeat** và **Auto-reconnection với Exponential Backoff**.

#### 7.1. Thời gian biểu (120 phút)
* **00 - 45m:** Viết hook `useRoomSocket`:
  - Trước khi kết nối, gọi API lấy Ticket: `POST /api/auth/ws-ticket`.
  - Gửi gói tin `PING` mỗi 25 giây để giữ kết nối không bị nhà mạng/proxy ngắt.
  - Tự động kết nối lại khi mất mạng (thời gian thử lại: $1s \rightarrow 2s \rightarrow 4s \rightarrow 8s$).
* **45 - 90m:** Dựng UI Phòng chờ: Mã mời to `EB2048`, nút sao chép link có tooltip "Đã chép!", danh sách 2 người chơi (vương miện chủ phòng 👑, badge Ready).
* **90 - 120m:** Đèn báo trạng thái kết nối mạng (Xanh lá: Đã kết nối, Vàng: Đang kết nối lại, Đỏ: Mất kết nối). Nút "Bắt đầu trận" chỉ active khi đủ 2 người Ready.

#### 7.2. Definition of Done (DoD):
  - Rút dây mạng / tắt Wifi trong 5 giây rồi bật lại $\rightarrow$ Socket tự động phục hồi kết nối mà người dùng không cần F5 trang web.
  - Chủ phòng bấm Bắt đầu $\rightarrow$ Nhận event `GAME_STARTING` $\rightarrow$ Tự động chuyển route sang Sàn đấu.

---

### NGÀY 8: UI SÀN ĐẤU & LOCAL DRAFT PERSISTENCE
**Mục tiêu Production:** Dựng giao diện Sàn đấu dịch câu (#3:4138); cơ chế tự động lưu bản dịch tạm vào `sessionStorage` để chống mất dữ liệu khi lỡ tay F5 hoặc rớt mạng; phím tắt `Ctrl + Enter`.

#### 8.1. Thời gian biểu (120 phút)
* **00 - 45m:** Dựng Layout Sàn đấu (Cột trái: Bài văn ngữ cảnh; Cột phải: Đồng hồ & Hộp tiêu chí AI).
* **45 - 85m:** Xây dựng `<ParagraphContext />`: Hiển thị toàn bộ câu chuyện, các câu xung quanh làm mờ `#6B7280`, câu đang dịch phóng to `20px` in đậm `#111827`.
* **85 - 120m:** Xây dựng `<TranslationEditor />`:
  - Viền xanh `#2563EB` khi active.
  - Lắng nghe phím tắt `Ctrl + Enter` (hoặc `Cmd + Enter`).
  - Lưu draft vào `sessionStorage`: `draft_EB2048_sentence_5`. Khi reload trang, ô nhập tự điền lại chữ đang gõ dở.

#### 8.2. Definition of Done (DoD):
  - Người dùng đang gõ dở câu dịch, bấm F5 tải lại trang $\rightarrow$ Bản dịch đang gõ vẫn còn nguyên vẹn trong ô nhập liệu.

---

### NGÀY 9: SERVER-AUTHORITATIVE MATCH ENGINE & KHỬ TRÙNG LẶP NỘP BÀI
**Mục tiêu Production:** Xây dựng vòng lặp thi đấu thời gian thực: Đồng hồ đếm ngược xác thực từ server (chống gian lận thời gian từ client), cơ chế nộp bài Idempotent (chống spam nộp đúp), đồng bộ thanh tiến độ đối thủ.

#### 9.1. Thời gian biểu (120 phút)
* **00 - 45m:** Server-authoritative Timer: Server lưu `sentence_started_at`. Khi nhận bản dịch, server kiểm tra `now - sentence_started_at <= 125s` (cho phép lệch 5s độ trễ mạng).
* **45 - 85m:** Idempotent Submit: Người dùng ấn gửi nhiều lần (hoặc lag mạng) chỉ ghi nhận 1 lần nộp duy nhất cho mỗi câu.
* **85 - 120m:** Đồng bộ tiến độ đối thủ: Khi Hoàng Nam gửi xong câu 5, màn hình Minh Anh cập nhật thanh tiến độ của Hoàng Nam tức thì. Khi cả 2 nộp đủ 10 câu, server chuyển trạng thái phòng sang `GRADING`.

#### 9.2. Definition of Done (DoD):
  - Client cố tình chỉnh sửa đồng hồ máy tính không thể gian lận thời gian làm bài của server.
  - Cả 2 người hoàn thành câu 10 $\rightarrow$ Server phát sự kiện `MATCH_GRADING` kích hoạt màn hình chờ AI chấm bài.

---

### NGÀY 10: AI GRADER SERVICE VỚI RESILIENCE & STRUCTURED OUTPUTS
**Mục tiêu Production:** Xây dựng dịch vụ chấm điểm AI sử dụng `tenacity` (Retry with Exponential Backoff + Jitter), kiểm soát Timeout chặt chẽ, parse kết quả bằng Pydantic `model_validate_json`, có cơ chế Fallback thân thiện nếu AI bên thứ ba bị sập.

#### 10.1. Thời gian biểu (120 phút)
* **00 - 45m:** Thiết kế Prompt chuẩn kỹ thuật trong `app/services/ai_grader.py` với System Instructions rõ ràng cho 4 tiêu chí (Đúng ý 40, Ngữ pháp 30, Từ vựng 20, Tự nhiên 10).
* **45 - 85m:** Tích hợp thư viện `tenacity`: Tự động thử lại tối đa 3 lần nếu gặp lỗi mạng hoặc HTTP 429/503 từ nhà cung cấp AI.
* **85 - 120m:** Viết hàm lưu kết quả chấm vào PostgreSQL (`matches`, `match_player_results`, `match_sentence_submissions`) và publish kết quả cuối cùng qua Redis kênh phòng đấu.

#### 10.2. Kỹ thuật chi tiết
* **Resilience Wrapper:**
  ```python
  @retry(
      stop=stop_after_attempt(3),
      wait=wait_exponential(multiplier=1, min=2, max=8),
      reraise=True
  )
  async def grade_with_llm(prompt: str) -> MatchGradingResult:
      # Async call to Gemini / OpenAI with 15s timeout
      ...
  ```
* **Definition of Done (DoD):**
  - Chạy thử nghiệm ngắt mạng giả lập $\rightarrow$ Hàm tự retry sau 2s, 4s và khôi phục khi mạng có lại.
  - Dữ liệu trả về khớp 100% Pydantic Model không có lỗi cú pháp JSON.

---

### NGÀY 11: UI KẾT QUẢ, REACT ERROR BOUNDARY & AI DIFF HIGHLIGHT
**Mục tiêu Production:** Dựng màn hình Kết quả (#3:4284); bọc component bằng **React Error Boundary** (tránh lỗi render làm trắng trang); hiển thị biểu đồ 4 tiêu chí và bộ so sánh Diff bản dịch (gạch đỏ từ sai, tô xanh từ gợi ý).

#### 11.1. Thời gian biểu (120 phút)
* **00 - 45m:** Bọc trang kết quả bằng `<ErrorBoundary>` với giao diện Fallback chuẩn. Dựng Banner vinh danh người thắng cuộc (`Bạn dẫn đầu · +5 điểm ELO`) kèm hiệu ứng pháo hoa `canvas-confetti`.
* **45 - 80m:** Dựng thẻ Điểm theo tiêu chí với 4 thanh Progress Bar (Đúng ý 36/40, Ngữ pháp 25/30, Từ vựng 17/20, Tự nhiên 8/10).
* **80 - 120m:** Dựng bộ xem lại chi tiết 10 câu: Tab chọn câu 1..10, hiển thị câu gốc, bản dịch của bạn vs bản dịch của đối thủ, và khung AI Diff Highlight (ví dụ gạch đỏ `walking`, tô xanh `to walk` kèm lời giải thích ngữ pháp).

#### 11.2. Definition of Done (DoD):
  - Giao diện render mượt mà, đúng chuẩn Figma `#3:4284`.
  - Cố tình truyền dữ liệu rỗng/hỏng vào 1 câu $\rightarrow$ Error Boundary bắt lỗi cục bộ và hiển thị thông báo thay vì sập trắng toàn bộ ứng dụng.

---

### NGÀY 12: MULTI-STAGE DOCKERFILES, INTEGRATION TESTS & DEPLOY TRÊN VPS 1-CORE
**Mục tiêu Production:** Đóng gói ứng dụng bằng Multi-stage Dockerfiles tối ưu dung lượng; viết bộ kiểm thử tự động (Integration Tests); chuẩn bị kịch bản triển khai trọn gói trên VPS 1 core / 2GB RAM.

#### 12.1. Thời gian biểu (120 phút)
* **00 - 45m:** Viết bộ test tự động với `pytest` và `httpx.AsyncClient`: Test luồng Đăng ký $\rightarrow$ Đăng nhập $\rightarrow$ Tạo phòng $\rightarrow$ Xin WebSocket Ticket.
* **45 - 85m:** Viết `Dockerfile` tối ưu:
  - Backend: `python:3.11-slim`, tạo non-root user `appuser`, chạy Uvicorn.
  - Frontend: Multi-stage build (`node:20-alpine` build ra `dist/` $\rightarrow$ copy sang `nginx:alpine` phục vụ file tĩnh).
* **85 - 120m:** Hoàn thiện file `docker-compose.prod.yml` (Nginx + Frontend + Backend + Postgres + Redis) và tài liệu hướng dẫn deploy 1 lệnh trên VPS.

#### 12.2. File `docker-compose.prod.yml` mẫu:
```yaml
version: '3.8'
services:
  nginx:
    image: nginx:alpine
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx.conf:/etc/nginx/nginx.conf:ro
      - frontend_dist:/usr/share/nginx/html:ro
    restart: unless-stopped
    depends_on:
      - backend

  backend:
    build: ./backend
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2
    env_file: .env.prod
    restart: unless-stopped
    depends_on:
      - postgres
      - redis

  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    volumes:
      - pgdata_prod:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    restart: unless-stopped

volumes:
  frontend_dist:
  pgdata_prod:
```

#### 12.3. Definition of Done (DoD):
  - Chạy lệnh `pytest` $\rightarrow$ Toàn bộ test integration vượt qua 100%.
  - Chạy `docker compose -f docker-compose.prod.yml build` $\rightarrow$ Build thành công không có warning bảo mật, tổng image gọn nhẹ (< 400MB).
  - Bạn có một hệ thống hoàn chỉnh, sẵn sàng đem ra thị trường phục vụ hàng trăm người dùng thực thụ!
