# KẾ HOẠCH DỰ ÁN ENGBATTLE (SPRINT PLAN 12 NGÀY)
**Thời lượng:** 2 tiếng/ngày · **Tổng thời gian:** 24 giờ  
**Tech Stack:** React (Vite + TypeScript + TailwindCSS), FastAPI (Python 3.11+), SQLite / PostgreSQL, WebSockets, Google Gemini AI / OpenAI.  
**Vai trò:** Bạn = Software Engineer (Developer) · Antigravity = Technical Lead / Senior Pair Programmer.

---

## 📅 TỔNG QUAN LỘ TRÌNH 12 NGÀY

| Giai đoạn | Ngày | Nội dung chính | Kết quả đạt được |
| :--- | :--- | :--- | :--- |
| **P1: Setup & Auth** | Ngày 1 | Project Setup & Monorepo Structure | Cả Backend & Frontend khởi động, "Hello World" |
| | Ngày 2 | Database Schema & Auth Backend (JWT) | API Đăng ký, Đăng nhập, Token Verification |
| | Ngày 3 | UI Auth (Đăng nhập, Đăng ký theo Figma) | Giao diện đăng nhập/ký hoàn chỉnh, lưu JWT |
| **P2: Lobby & Rooms** | Ngày 4 | Room Management Backend (REST API) | Tạo phòng, sinh mã PIN, danh sách phòng mở |
| | Ngày 5 | UI Lobby & Modal Tạo/Tham gia phòng | Giao diện danh sách phòng và modal tạo phòng |
| **P3: Real-time Socket** | Ngày 6 | WebSocket Hub & Waiting Room Backend | Quản lý kết nối phòng chờ, trạng thái Ready |
| | Ngày 7 | UI Phòng chờ (Waiting Room Figma #3:3981) | Đồng bộ 2 người chơi thời gian thực qua WebSocket |
| **P4: Battle Arena** | Ngày 8 | UI Sàn đấu (Battle Arena Figma #3:4138) | Đọc ngữ cảnh bài văn, highlight câu, phím Ctrl+Enter |
| | Ngày 9 | Real-time Match Engine & Timer | Đồng hồ 2 phút/câu, nộp bài, đồng bộ tiến độ đối thủ |
| **P5: AI Grading** | Ngày 10 | AI Grader Service (Prompt & Structured JSON) | Chấm 4 tiêu chí (Đúng ý, Ngữ pháp, Từ vựng, Tự nhiên) |
| | Ngày 11 | UI Kết quả & Nhận xét AI (Figma #3:4284) | Bảng điểm, tiến trình tiêu chí, Diff highlight câu |
| **P6: Polish & Wrap** | Ngày 12 | End-to-End Testing & Tinh chỉnh trải nghiệm | Hoàn thiện 1 luồng trọn vẹn từ tạo phòng đến nhận điểm |

---

## 📌 CHI TIẾT TỪNG NGÀY LÀM VIỆC (2 TIẾNG / NGÀY)

---

### NGÀY 1: KHỞI TẠO NỀN TẢNG DỰ ÁN (PROJECT SCAFFOLDING)
**Mục tiêu:** Thiết lập cấu trúc thư mục chuẩn monorepo, cài đặt dependencies cho Backend FastAPI và Frontend React, cấu hình CORS và script chạy dev.

#### 1.1. Thời gian biểu (120 phút)
* **00 - 45m:** Cài đặt FastAPI backend, virtualenv (`venv`), uvicorn, pydantic, sqlalchemy.
* **45 - 90m:** Cài đặt React Vite frontend với TypeScript, Lucide Icons, cấu hình Tailwind CSS / CSS design tokens.
* **90 - 120m:** Thiết lập CORS trên FastAPI và tạo endpoint test `GET /api/health`. Viết script chạy tiện lợi.

#### 1.2. Kỹ thuật chi tiết
* **Backend structure:**
  ```
  backend/
  ├── app/
  │   ├── api/
  │   ├── core/config.py
  │   ├── models/
  │   ├── schemas/
  │   └── main.py
  ├── requirements.txt
  └── venv/
  ```
* **Endpoint:**
  * `GET /api/health` $\rightarrow$ Trả về `{"status": "ok", "app": "EngBattle"}`
* **Definition of Done (DoD):**
  - Chạy `uvicorn app.main:app --reload` truy cập được Swagger Docs tại `http://localhost:8000/docs`.
  - Chạy `npm run dev` ở frontend truy cập được `http://localhost:5173` hiển thị giao diện chào mừng có gọi API health thành công.

---

### NGÀY 2: DATABASE MODELS & AUTH BACKEND
**Mục tiêu:** Thiết kế bảng cơ sở dữ liệu cho User và xây dựng API xác thực JWT (Đăng ký, Đăng nhập, Lấy thông tin cá nhân).

#### 2.1. Thời gian biểu (120 phút)
* **00 - 40m:** Thiết kế Database Schema với SQLAlchemy / SQLite (`User` table).
* **40 - 80m:** Viết hàm mã hóa mật khẩu (Passlib/Bcrypt) và sinh JWT Token (PyJWT / Python-jose).
* **80 - 120m:** Viết 3 API Endpoint và kiểm thử trực tiếp trên Swagger UI.

#### 2.2. Kỹ thuật chi tiết
* **Database Model (`User`):**
  * `id`: Integer (Primary Key)
  * `email`: String (Unique, Indexed)
  * `username`: String (Unique)
  * `hashed_password`: String
  * `full_name`: String
  * `avatar_initials`: String (ví dụ: "MA", "HN" như trên Figma)
  * `elo_rating`: Integer (Default: 1000)
  * `created_at`: DateTime
* **API Endpoints:**
  1. `POST /api/auth/register`
     * Request: `{"email": "user@example.com", "username": "minhanh", "password": "securepassword", "full_name": "Minh Anh"}`
     * Response (201): `{"id": 1, "email": "user@example.com", "username": "minhanh", "full_name": "Minh Anh", "avatar_initials": "MA"}`
  2. `POST /api/auth/login`
     * Request: `{"username": "minhanh", "password": "securepassword"}`
     * Response (200): `{"access_token": "ey...", "token_type": "bearer", "user": {...}}`
  3. `GET /api/auth/me` (Protected with Bearer Token)
     * Header: `Authorization: Bearer <token>`
     * Response (200): Thông tin profile người dùng.
* **Definition of Done (DoD):**
  - Test đăng ký và đăng nhập trên `/docs` trả về JWT token hợp lệ.
  - Test gọi `/api/auth/me` khi không có token báo `401 Unauthorized`.

---

### NGÀY 3: GIAO DIỆN AUTH THEO FIGMA (REACT)
**Mục tiêu:** Hiện thực hóa 2 màn hình Figma: `EngBattle · Đăng nhập` (#3:5252) và `EngBattle · Đăng ký` (#3:5339).

#### 3.1. Thời gian biểu (120 phút)
* **00 - 45m:** Tạo Layout chung với Header (Logo Tia chớp ⚡, thương hiệu EngBattle) và 2 cột (Cột giới thiệu ví dụ câu song ngữ + Cột form đăng nhập/đăng ký).
* **45 - 90m:** Xây dựng Form state, validate ô nhập liệu (email, mật khẩu).
* **90 - 120m:** Tích hợp gọi API từ Axios/Fetch, lưu `access_token` vào `localStorage`, chuyển trang sau khi đăng nhập thành công.

#### 3.2. Kỹ thuật chi tiết
* **Components:**
  * `<NavbarAuth />`: Thanh điều hướng phía trên.
  * `<TranslationPreviewCard />`: Cột bên trái hiển thị ngữ cảnh câu mẫu song ngữ minh họa phương pháp học.
  * `<LoginForm />` & `<RegisterForm />`: Form với input states và loading indicator.
* **State Management:**
  * `AuthContext` hoặc `useAuth` hook để lưu trạng thái đăng nhập toàn ứng dụng.
* **Definition of Done (DoD):**
  - Giao diện khớp phong cách Figma (nền xám nhạt `#F9FAFB`, thẻ trắng bo góc 18px viền `#E5E7EB`, nút bấm xanh `#2563EB`).
  - Đăng ký tài khoản mới $\rightarrow$ Tự động đăng nhập $\rightarrow$ Lưu token $\rightarrow$ Chuyển sang màn hình danh sách phòng.

---

### NGÀY 4: ROOM MANAGEMENT BACKEND (REST API)
**Mục tiêu:** Xây dựng logic quản lý phòng đấu: tạo phòng mới, tạo mã PIN 6 ký tự (ví dụ: `EB2048`), bảo vệ mật khẩu, truy vấn phòng mở.

#### 4.1. Thời gian biểu (120 phút)
* **00 - 40m:** Tạo Database Models: `Room`, `RoomParticipant`, `SentenceStory`.
* **40 - 80m:** Viết API tạo phòng (sinh mã PIN ngẫu nhiên, mã hóa mật khẩu phòng nếu có).
* **80 - 120m:** Viết API lấy danh sách phòng public và API join phòng bằng PIN/mật khẩu.

#### 4.2. Kỹ thuật chi tiết
* **Database Models:**
  * `Room`: `id`, `code` (EB2048), `title` ("Chuyến đi Đà Lạt"), `host_id`, `story_id`, `total_sentences` (10), `is_private` (Boolean), `password_hash`, `status` ("waiting", "in_battle", "finished"), `created_at`.
  * `SentenceStory`: Chứa toàn bộ câu chuyện tiếng Việt và các câu mẫu để làm đề bài.
* **API Endpoints:**
  1. `POST /api/rooms` (Create Room)
     * Request: `{"title": "Chuyến đi Đà Lạt", "total_sentences": 10, "is_private": true, "password": "123", "story_id": 1}`
     * Response (201): `{"room_code": "EB2048", "title": "...", "status": "waiting"}`
  2. `GET /api/rooms/public` (List Rooms)
     * Response (200): `[{"code": "EB2048", "title": "...", "player_count": 1, "max_players": 2, "is_private": false}]`
  3. `POST /api/rooms/verify-access` (Check PIN & Password)
     * Request: `{"room_code": "EB2048", "password": "123"}`
     * Response (200): `{"access_granted": true, "room_code": "EB2048"}`
* **Definition of Done (DoD):**
  - Seed sẵn 1 câu chuyện mẫu *"Một ngày ở Đà Lạt"* (10 câu) vào database.
  - Tạo phòng thành công từ Swagger UI, nhận mã PIN 6 ký tự và kiểm tra được bảo mật phòng.

---

### NGÀY 5: UI LOBBY & TẠO/THAM GIA PHÒNG (REACT)
**Mục tiêu:** Dựng giao diện `EngBattle · Danh sách phòng đang mở` (#3:5426) và `Tạo hoặc tham gia phòng` (#3:3824).

#### 5.1. Thời gian biểu (120 phút)
* **00 - 45m:** Dựng Dashboard Header với User Profile (`Minh Anh`, avatar `MA`, menu dropdown).
* **45 - 80m:** Dựng thẻ **Tạo phòng** (chọn số câu: 3, 5, 8, 10; switch toggle bảo vệ mật khẩu) và thẻ **Tham gia phòng** (ô nhập PIN 6 số, ô mật khẩu).
* **80 - 120m:** Dựng bảng danh sách các phòng đang mở và kết nối API tạo/tham gia phòng.

#### 5.2. Kỹ thuật chi tiết
* **Components:**
  * `<MatchSteps currentStep={1} />`: Thanh tiến trình 4 bước (`01 Vào phòng` đang active).
  * `<CreateRoomCard />`: Thẻ tạo phòng với bộ chọn số lượng câu và toggle password.
  * `<JoinRoomCard />`: Thẻ tham gia phòng bằng mã PIN.
  * `<PublicRoomList />`: Danh sách phòng đang chờ đối thủ.
* **Definition of Done (DoD):**
  - Người dùng bấm "Tạo phòng" $\rightarrow$ Gọi API $\rightarrow$ Nhận mã PIN $\rightarrow$ Tự động chuyển hướng tới URL `/room/:room_code`.
  - Nhập mã PIN của phòng khác $\rightarrow$ Kiểm tra hợp lệ $\rightarrow$ Chuyển hướng vào phòng tương ứng.

---

### NGÀY 6: WEBSOCKET HUB & LOGIC PHÒNG CHỜ (BACKEND)
**Mục tiêu:** Hiện thực hóa WebSocket Connection Manager trên FastAPI để điều phối phòng đấu 1v1.

#### 6.1. Thời gian biểu (120 phút)
* **00 - 40m:** Xây dựng `ConnectionManager` class quản lý danh sách kết nối theo `room_code`.
* **40 - 80m:** Xử lý sự kiện WebSocket: `JOIN_ROOM`, `LEAVE_ROOM`, `TOGGLE_READY`.
* **80 - 120m:** Xử lý sự kiện `START_GAME`: Chỉ chủ phòng được bấm, chỉ bấm được khi cả 2 đã Ready. Broadcast bắt đầu trận.

#### 6.2. Kỹ thuật chi tiết
* **WebSocket Endpoint:** `ws://localhost:8000/ws/room/{room_code}?token={jwt}`
* **Message Protocols:**
  * Client $\rightarrow$ Server:
    * `{"action": "TOGGLE_READY"}`
    * `{"action": "START_GAME"}`
  * Server $\rightarrow$ Clients (Broadcast):
    * `{"event": "ROOM_STATE_UPDATED", "players": [{"id": 1, "name": "Minh Anh", "is_host": true, "is_ready": true}, ...], "can_start": true}`
    * `{"event": "GAME_STARTING", "countdown_seconds": 3, "story_id": 1}`
* **Definition of Done (DoD):**
  - Mở 2 terminal hoặc 2 client WebSocket test (Postman / Browser Console), kết nối cùng vào phòng `EB2048`.
  - Client 1 toggle Ready $\rightarrow$ Client 2 nhận được ngay lập tức event cập nhật trạng thái.

---

### NGÀY 7: UI PHÒNG CHỜ REALTIME (FIGMA #3:3981)
**Mục tiêu:** Dựng giao diện `EngBattle · Phòng chờ` (#3:3981), kết nối WebSocket hiển thị 2 người chơi realtime.

#### 7.1. Thời gian biểu (120 phút)
* **00 - 40m:** Dựng giao diện Phòng chờ: Mã mời to rõ `EB2048` kèm nút "Sao chép mã" và badge "Riêng tư".
* **40 - 80m:** Dựng thẻ thành viên (Chủ phòng với vương miện 👑, đối thủ) kèm nhãn trạng thái `Đã sẵn sàng` / `Chưa sẵn sàng`.
* **80 - 120m:** Viết hook `useRoomSocket` trong React để lắng nghe WebSocket và điều khiển nút "Bắt đầu trận đấu".

#### 7.2. Kỹ thuật chi tiết
* **Figma Specs:**
  * Mã phòng font size 28px đậm nét.
  * Thẻ người chơi bo góc 18px, viền xám `#E5E7EB`.
  * Nút "Rời phòng" cạnh tiêu đề.
  * Hộp thông số trận đấu bên phải: 10 câu, 2 phút/câu.
* **Definition of Done (DoD):**
  - Mở 2 cửa sổ trình duyệt (1 tab thường, 1 tab ẩn danh với 2 tài khoản khác nhau).
  - Cả 2 cùng vào phòng `EB2048` $\rightarrow$ Thấy tên nhau xuất hiện.
  - Cả 2 ấn "Sẵn sàng" $\rightarrow$ Chủ phòng ấn "Bắt đầu trận" $\rightarrow$ Cả 2 trình duyệt tự động chuyển sang trang Thi đấu!

---

### NGÀY 8: UI SÀN ĐẤU THI ĐẤU DỊCH CÂU (FIGMA #3:4138)
**Mục tiêu:** Xây dựng giao diện Sàn đấu dịch câu với ngữ cảnh toàn bài văn, highlight câu hiện tại và ô nhập liệu thông minh.

#### 8.1. Thời gian biểu (120 phút)
* **00 - 45m:** Dựng Layout Sàn đấu (Cột trái: Bài dịch & Tiến độ; Cột phải: Đồng hồ đếm ngược & Thông tin lưu ý chấm điểm).
* **45 - 85m:** Xây dựng Component `<ParagraphContext />`: Hiển thị toàn bộ bài văn, các câu xung quanh màu xám nhạt `#6B7280`, riêng câu đang dịch được phóng to `font-size: 20px`, in đậm `#111827`.
* **85 - 120m:** Xây dựng ô soạn thảo bản dịch `<TranslationEditor />` với viền xanh `#2563EB`, lắng nghe phím tắt `Ctrl + Enter` để submit.

#### 8.2. Kỹ thuật chi tiết
* **Figma Mapping:**
  * Tiến trình: `Câu 06 / 10`, `Đã gửi 5 câu`.
  * Khung câu tiếng Việt với nhãn ngôn ngữ `[VI]` và icon quote.
  * Hộp bên lề: Đồng hồ giới hạn thời gian (badge màu cam `Còn 01:45`).
  * Khung nhắc nhở tiêu chí chấm AI: *Đúng ý · Ngữ pháp · Từ vựng · Tự nhiên*.
* **Definition of Done (DoD):**
  - Giao diện sàn đấu render chuẩn xác từng chi tiết theo Figma.
  - Người dùng gõ bản dịch và nhấn `Ctrl + Enter` $\rightarrow$ Lưu bản dịch vào state và kích hoạt sự kiện submit.

---

### NGÀY 9: REAL-TIME MATCH ENGINE & COUNTDOWN TIMER
**Mục tiêu:** Hoàn thiện vòng lặp thi đấu (Game Loop): Đồng hồ 2 phút/câu đồng bộ server, chuyển câu tự động, nộp bài thời gian thực.

#### 9.1. Thời gian biểu (120 phút)
* **00 - 40m:** Viết hook `useCountdownTimer` đếm ngược chính xác, phát chuông/cảnh báo khi còn dưới 15 giây.
* **40 - 80m:** WebSocket logic: Khi hết 2 phút hoặc khi người chơi ấn "Gửi & sang câu tiếp theo", gửi bản dịch lên server và tăng `current_sentence_index`.
* **80 - 120m:** Đồng bộ thanh tiến độ đối thủ: Khi đối thủ gửi xong 1 câu, thanh tiến độ của đối thủ trên màn hình của bạn cập nhật tức thì. Khi cả hai hoàn thành câu 10, tự động chuyển sang trạng thái chờ chấm bài.

#### 9.2. Kỹ thuật chi tiết
* **WebSocket Events:**
  * Client $\rightarrow$ Server:
    ```json
    {
      "action": "SUBMIT_SENTENCE",
      "sentence_index": 5,
      "translation": "Although it was raining, we still decided to walk around the lake."
    }
    ```
  * Server $\rightarrow$ Clients:
    ```json
    {
      "event": "OPPONENT_PROGRESS",
      "player_id": 2,
      "completed_count": 6,
      "total": 10
    }
    ```
* **Definition of Done (DoD):**
  - Cả 2 người chơi cùng thi đấu trực tiếp qua lại 10 câu.
  - Khi người chơi thứ hai nộp xong câu 10 $\rightarrow$ Server nhận đầy đủ 20 bản dịch và broadcast event `MATCH_COMPLETED`.

---

### NGÀY 10: TÍCH HỢP AI CHẤM ĐIỂM (BACKEND AI SERVICE)
**Mục tiêu:** Xây dựng AI Grader Service sử dụng Google Gemini API hoặc OpenAI API để chấm điểm 4 tiêu chí và phân tích ngữ pháp chi tiết.

#### 10.1. Thời gian biểu (120 phút)
* **00 - 40m:** Thiết kế Prompt chuyên biệt cho dịch thuật Anh - Việt kèm Pydantic Schema cho Output JSON.
* **40 - 80m:** Viết module `app/services/ai_grader.py` gọi API AI và parse kết quả chấm điểm.
* **80 - 120m:** Viết background task lưu kết quả vào database (`MatchResult`, `SentenceReview`) và gửi kết quả về cho client qua WebSocket.

#### 10.2. Kỹ thuật chi tiết
* **Pydantic Schema Chấm điểm:**
  ```python
  class CriteriaScore(BaseModel):
      meaning: int       # Đúng ý (max 40)
      grammar: int       # Ngữ pháp (max 30)
      vocabulary: int    # Từ vựng (max 20)
      naturalness: int   # Tự nhiên (max 10)
      total: int         # Tổng (max 100)

  class SentenceFeedback(BaseModel):
      sentence_index: int
      source_vi: str
      submitted_en: str
      score: float       # Điểm trên thang 10
      ai_suggested_en: str
      grammar_explanation: str
      error_highlight: str
  ```
* **Definition of Done (DoD):**
  - Viết test script gửi cặp câu mẫu: *"Mặc dù trời mưa, chúng tôi vẫn quyết định đi bộ quanh hồ"* + bản dịch *"Although it was raining, we still decided walking around the lake."*
  - AI chấm đúng điểm ngữ pháp (trừ điểm lỗi `decided walking` thay vì `decided to walk`) và trả về lời giải thích ngữ pháp chuẩn xác.

---

### NGÀY 11: UI KẾT QUẢ VÀ NHẬN XÉT AI (FIGMA #3:4284)
**Mục tiêu:** Xây dựng màn hình tổng kết vinh danh người chiến thắng, hiển thị thang điểm 4 tiêu chí và bộ xem lại chi tiết từng câu.

#### 11.1. Thời gian biểu (120 phút)
* **00 - 45m:** Dựng Banner tổng kết: Tên trận đấu, huy hiệu chiến thắng (`Bạn dẫn đầu · +5 điểm ELO`), thẻ điểm 2 người chơi (Minh Anh 86đ vs Hoàng Nam 81đ).
* **45 - 80m:** Dựng hộp **Điểm của bạn theo tiêu chí** với các thanh Progress Bar trực quan: Đúng ý (36/40), Ngữ pháp (25/30), Từ vựng (17/20), Tự nhiên (8/10).
* **80 - 120m:** Dựng component **Học từ bài dịch (Xem lại từng câu)**: Danh sách tab từ Câu 1 đến 10 kèm điểm số từng câu, so sánh bản dịch gốc với bản dịch gợi ý từ AI có highlight từ cần sửa (`to walk`).

#### 11.2. Kỹ thuật chi tiết
* **Components:**
  * `<MatchSummaryBanner />`: Vinh danh người thắng/thua, hiển thị ELO tăng/giảm.
  * `<CriteriaScoreCard />`: Thanh đo 4 tiêu chí điểm.
  * `<SentenceReviewAccordion />`: Chọn xem từng câu (Tab 1 $\rightarrow$ 10).
  * `<AiDiffSuggestion />`: Tô màu đỏ từ dùng sai, tô màu xanh từ AI gợi ý thay thế.
* **Definition of Done (DoD):**
  - Giao diện khớp 100% với màn hình Figma `#3:4284`.
  - Người dùng bấm vào từng câu xem lại mượt mà, thấy rõ lỗi sai ngữ pháp để rút kinh nghiệm.

---

### NGÀY 12: KIỂM THỬ TOÀN DIỆN, POLISH & TỔNG KẾT (END-TO-END DEMO)
**Mục tiêu:** Rà soát toàn bộ luồng từ A đến Z, xử lý các trường hợp ngoại lệ (mất kết nối mạng, người chơi thoát giữa trận), hoàn thiện dự án.

#### 12.1. Thời gian biểu (120 phút)
* **00 - 40m:** Chạy test trọn vẹn 1 trận đấu thực tế giữa 2 trình duyệt: Đăng ký $\rightarrow$ Tạo phòng $\rightarrow$ Chờ đối thủ $\rightarrow$ Thi đấu 10 câu $\rightarrow$ Nhận bảng điểm AI.
* **40 - 80m:** Bổ sung xử lý lỗi: Hiển thị Toast thông báo khi phòng đầy, khi sai mật khẩu, khi đối thủ ngắt kết nối giữa chừng.
* **80 - 120m:** Viết file `README.md` hướng dẫn chạy dự án cho người khác, lưu trữ Git commit và tổng kết bài học kinh nghiệm.

#### 12.2. Definition of Done (DoD):
  - Dự án chạy mượt mà không có lỗi console hay crash server.
  - Bạn có một sản phẩm thực thụ hoàn chỉnh trong portfolio để khoe với bạn bè và nhà tuyển dụng!

---

## 🛠️ NGUYÊN TẮC LÀM VIỆC DÀNH CHO DEV (BEST PRACTICES)

1. **Tuân thủ đúng 2 tiếng/ngày:** Không làm dồn dập, tập trung cao độ 120 phút mỗi ngày để hình thành thói quen code bền bỉ.
2. **Commit Git sau mỗi buổi:** Mỗi ngày kết thúc với 1 commit rõ ràng (ví dụ: `feat(arena): implement countdown timer and submit shortcut`).
3. **Tôi (AI Pair Programmer) sẽ đồng hành:** Mỗi ngày bạn chỉ cần mở IDE lên và bảo tôi: *"Bắt đầu Ngày X"*. Tôi sẽ đóng vai Senior Dev hướng dẫn bạn từng dòng code, giải thích cặn kẽ vì sao lại viết như vậy!
