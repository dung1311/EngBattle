# KIẾN TRÚC HỆ THỐNG ENGBATTLE (SYSTEM ARCHITECTURE)

## 1. TỔNG QUAN HỆ THỐNG (SYSTEM OVERVIEW)

**EngBattle** là nền tảng thi đấu dịch thuật tiếng Anh - tiếng Việt thời gian thực (Real-time 1v1 English Translation Battle Platform). Ứng dụng kết hợp giữa cơ chế đấu phòng trực tiếp (WebSockets) và hệ thống trí tuệ nhân tạo (AI Grader) để tự động phân tích ngữ cảnh câu chuyện, chấm điểm bản dịch theo 4 tiêu chí chuẩn mực, và chỉ ra lỗi ngữ pháp cụ thể cho từng câu.

```
+-----------------------------------------------------------------------+
|                           CLIENT (BROWSER)                            |
|  React 18+ (Vite, TypeScript, TailwindCSS, Lucide Icons, Canvas-Confetti) |
+-----------------------------------------------------------------------+
                               ▲          ▲
                   REST (HTTP) │          │ WebSocket (ws://)
                               ▼          ▼
+-----------------------------------------------------------------------+
|                          BACKEND API GATEWAY                          |
|                 FastAPI (Python 3.11+, Uvicorn, ASGI)                 |
|                                                                       |
|  +-------------------+  +-------------------+  +-------------------+  |
|  |    Auth Router    |  |    Room Router    |  | WebSocket Router  |  |
|  |  (JWT, Bcrypt)    |  |  (CRUD Rooms)     |  |  (Room Hub, Sync) |  |
|  +-------------------+  +-------------------+  +-------------------+  |
|                                                         │             |
|                                                         ▼             |
|                                                +-------------------+  |
|                                                | AI Grader Service |  |
|                                                | (Google Gemini /  |  |
|                                                |  OpenAI API)      |  |
|                                                +-------------------+  |
+-----------------------------------------------------------------------+
                               ▲
                               │ SQLAlchemy ORM / Async Engine
                               ▼
+-----------------------------------------------------------------------+
|                          DATABASE STORAGE & CACHE                     |
|        PostgreSQL 16 (Async Engine) + Redis 7 (Pub/Sub & Ticket Cache) |
+-----------------------------------------------------------------------+
```

---

## 2. CÔNG NGHỆ SỬ DỤNG (TECH STACK)

### 2.1. Frontend
* **Core Framework:** React 18+ với Vite (Build tool siêu nhanh, Hot Module Replacement).
* **Ngôn ngữ:** TypeScript (Chặt chẽ về kiểu dữ liệu, tránh lỗi runtime giữa Frontend và Backend).
* **Styling:** Tailwind CSS kết hợp CSS Design Tokens trích xuất trực tiếp từ Figma.
* **Icons:** `lucide-react` (Bộ icon đồng bộ với thiết kế: `zap`, `circle-help`, `trophy`, `copy`, `lock`, `coffee`, v.v.).
* **State & Networking:**
  * `Axios` cho REST API calls kèm Request/Response Interceptors (tự động đính kèm Bearer JWT Token, xử lý 401 tập trung).
  * Native WebSockets API bọc trong Custom React Hook (`useRoomSocket`) có Heartbeat (Ping/Pong) và Auto-Reconnect (Exponential Backoff).
* **Resilience:** React Error Boundary bọc các route trọng yếu để ngăn sập giao diện.
* **Router:** `react-router-dom` v6 (Client-side routing).

### 2.2. Backend
* **Web Framework:** FastAPI (Hiệu năng cực cao nhờ Starlette & Pydantic, hỗ trợ bất đồng bộ `async/await` và tự động sinh tài liệu OpenAPI Swagger tại `/docs`).
* **ASGI Server:** `uvicorn` hỗ trợ đa workers (`--workers 2`).
* **Database & ORM:** PostgreSQL 16 kết hợp SQLAlchemy 2.0 (Async Engine qua `asyncpg` + Connection Pool) và Alembic quản lý migrations có versioning.
* **Cache & Message Broker:** Redis 7 (Quản lý vé Ticket Handshake 30s và phân phối tin nhắn WebSocket thời gian thực qua Redis Pub/Sub).
* **Bảo mật:** 
  * `passlib[bcrypt]` để băm mật khẩu người dùng và mật khẩu phòng (`rounds=12`).
  * `python-jose[cryptography]` để sinh và xác thực JSON Web Token (JWT).
  * `slowapi` rate limiting ngăn brute-force và DDoS.
* **AI Integration & Resilience:** Google Gemini API (`google-generativeai`) hoặc OpenAI API (`openai`), sử dụng kỹ thuật **Structured Outputs** (Pydantic Models) kết hợp **Tenacity** (Retry with Exponential Backoff + Jitter).

---

## 3. CÁC MODULE CHÍNH (CORE MODULES)

### 3.1. Module Xác thực (Authentication Module)
* Quản lý đăng ký tài khoản, đăng nhập, bảo vệ các endpoint yêu cầu quyền truy cập.
* Mã hóa mật khẩu một chiều bằng thuật toán `bcrypt` với muối (salt).
* Phiên đăng nhập được duy trì thông qua access token dạng Stateless JWT với thời hạn hết hạn (thường là 7 ngày).

### 3.2. Module Quản lý Phòng (Room Management Module)
* Tạo phòng thi đấu mới với các cấu hình:
  * Tên phòng (ví dụ: *"Chuyến đi Đà Lạt"*).
  * Bộ đề câu chuyện (`story_id`).
  * Số lượng câu dịch (3, 5, 8, hoặc 10 câu).
  * Chế độ công khai (Public) hoặc riêng tư (Private) có mật khẩu.
* Sinh mã phòng PIN ngẫu nhiên 6 ký tự gồm chữ và số (ví dụ: `EB2048`).
* Quản lý trạng thái vòng đời của phòng:
  `WAITING` (Đang chờ) $\rightarrow$ `IN_BATTLE` (Đang thi đấu) $\rightarrow$ `GRADING` (Đang chấm điểm) $\rightarrow$ `FINISHED` (Hoàn thành).

### 3.3. Module Điều phối Thời gian thực (WebSocket Match Coordinator)
* Quản lý các kết nối socket hoạt động thông qua một `ConnectionManager` tập trung.
* Mỗi phòng là một kênh (channel / room pool) riêng biệt gồm tối đa 2 người chơi (1v1).
* Xử lý các sự kiện:
  1. Người chơi tham gia phòng (`PLAYER_JOINED`).
  2. Người chơi bật/tắt trạng thái sẵn sàng (`TOGGLE_READY`).
  3. Bắt đầu trận đấu (`GAME_STARTING` với đếm ngược 3 giây).
  4. Nộp bài từng câu (`SUBMIT_SENTENCE`).
  5. Cập nhật tiến độ đối thủ theo thời gian thực (`OPPONENT_PROGRESS`).
  6. Xử lý khi có người chơi ngắt kết nối đột ngột (`PLAYER_DISCONNECTED`).

### 3.4. Module AI Chấm điểm Dịch thuật (AI Grader Service)
* Đóng vai trò là giám khảo dịch thuật tự động.
* Đọc ngữ cảnh toàn bộ câu chuyện và từng câu nguồn tiếng Việt.
* Chấm điểm độc lập cho cả 2 người chơi theo **4 tiêu chí**:
  1. **Đúng ý (Fidelity & Meaning):** Tối đa 40 điểm.
  2. **Ngữ pháp (Grammar Accuracy):** Tối đa 30 điểm.
  3. **Từ vựng & Kết hợp từ (Vocabulary & Collocations):** Tối đa 20 điểm.
  4. **Tự nhiên (Fluency & Naturalness):** Tối đa 10 điểm.
  * *Tổng điểm tối đa: 100 điểm.*
* So sánh bản dịch người dùng với câu chuẩn, sinh ra phần phân tích sự khác nhau (Diff), chỉ ra từ nào sai (tô đỏ) và từ nào nên thay thế (tô xanh), kèm lời giải thích ngữ pháp ngắn gọn, dễ hiểu.

---

## 4. LUỒNG DỮ LIỆU ĐIỂN HÌNH (DATA FLOW DIAGRAM)

Dưới đây là Sequence Diagram minh họa chi tiết luồng một trận đấu từ khi tạo phòng đến khi nhận kết quả:

```mermaid
sequenceDiagram
    autonumber
    actor PlayerA as Minh Anh (Host)
    actor PlayerB as Hoàng Nam (Guest)
    participant ClientA as React App (A)
    participant ClientB as React App (B)
    participant API as FastAPI REST / WS
    participant AI as Gemini AI Grader
    participant DB as Database

    %% Bước 1: Tạo phòng
    PlayerA->>ClientA: Nhập thông tin & Bấm "Tạo phòng"
    ClientA->>API: POST /api/rooms (Title, 10 câu, Private)
    API->>DB: INSERT Room (code="EB2048", status="waiting")
    API-->>ClientA: 201 Created (room_code="EB2048")
    ClientA->>ClientA: Điều hướng tới /room/EB2048

    %% Bước 2: Kết nối WebSocket & Phòng chờ
    ClientA->>API: ws://.../ws/room/EB2048?token=jwtA
    API-->>ClientA: ROOM_STATE (PlayerA in room)
    
    PlayerB->>ClientB: Nhập mã "EB2048" & Bấm tham gia
    ClientB->>API: ws://.../ws/room/EB2048?token=jwtB
    API-->>ClientA: PLAYER_JOINED (Hoàng Nam đã vào)
    API-->>ClientB: ROOM_STATE (Minh Anh + Hoàng Nam)

    PlayerB->>ClientB: Bấm "Sẵn sàng"
    ClientB->>API: WS {"action": "TOGGLE_READY"}
    API-->>ClientA: PLAYER_READY (Hoàng Nam READY)

    PlayerA->>ClientA: Bấm "Bắt đầu trận"
    ClientA->>API: WS {"action": "START_GAME"}
    API-->>ClientA: GAME_START (Story, Câu 1..10)
    API-->>ClientB: GAME_START (Story, Câu 1..10)

    %% Bước 3: Sàn đấu
    Note over ClientA, ClientB: Cả 2 cùng đếm ngược 2 phút/câu
    PlayerA->>ClientA: Dịch câu 1 & Bấm Ctrl+Enter
    ClientA->>API: WS {"action": "SUBMIT_SENTENCE", "index": 0, "text": "..."}
    API-->>ClientB: OPPONENT_PROGRESS (Minh Anh xong 1/10)

    %% Bước 4: Chấm điểm
    Note over ClientA, ClientB: Cả 2 nộp đủ 10 câu
    API->>DB: UPDATE Room status = "grading"
    API-->>ClientA: MATCH_STATUS ("grading")
    API-->>ClientB: MATCH_STATUS ("grading")

    API->>AI: Gửi Prompt + 10 câu x 2 người chơi
    AI-->>API: JSON: Điểm 4 tiêu chí + Gợi ý sửa từng câu
    API->>DB: INSERT MatchResult, SentenceFeedback

    API-->>ClientA: MATCH_RESULTS (Minh Anh 86đ, Hoàng Nam 81đ)
    API-->>ClientB: MATCH_RESULTS (Minh Anh 86đ, Hoàng Nam 81đ)
```

---

## 5. THIẾT KẾ BẢO MẬT (SECURITY DESIGN)

1. **Bảo vệ mật khẩu:**
   * Mật khẩu người dùng và mật khẩu phòng luôn được hash qua Bcrypt trước khi lưu vào DB. Không bao giờ lưu trữ plain-text password.
2. **Cơ chế xác thực WebSocket:**
   * Kết nối WebSocket được xác thực thông qua Query parameter `?token=<jwt_access_token>`.
   * Backend giải mã token ngay trong quá trình Handshake (`websocket.accept()`). Nếu token không hợp lệ hoặc hết hạn, socket bị từ chối với status code `4001 Unauthorized`.
3. **CORS Policy:**
   * Cấu hình tường lửa CORS trên FastAPI chỉ chấp nhận nguồn đáng tin cậy từ Frontend (mặc định `http://localhost:5173` ở môi trường dev).
4. **Input Validation:**
   * Sử dụng 100% Pydantic Schemas để kiểm duyệt kiểu dữ liệu, độ dài chuỗi, ký tự đặc biệt trước khi xử lý, ngăn chặn hoàn toàn SQL Injection và XSS.
