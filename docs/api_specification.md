# ĐẶC TẢ GIAO THỨC API VÀ WEBSOCKET (API & WEBSOCKET SPECIFICATION)

Tài liệu này quy định chi tiết toàn bộ các REST API endpoints và cấu trúc các gói tin thời gian thực qua giao thức WebSocket cho dự án **EngBattle**.

---

## 1. NGUYÊN TẮC CHUNG (GENERAL STANDARDS)

* **Base URL (Local Development):** `http://localhost:8000`
* **WebSocket URL:** `ws://localhost:8000`
* **Format:** `application/json` (Encoding: `UTF-8`)
* **Authentication Header:**
  ```http
  Authorization: Bearer <access_token>
  ```
* **Mã trạng thái HTTP chuẩn:**
  * `200 OK`: Yêu cầu thành công.
  * `201 Created`: Tạo mới bản ghi thành công.
  * `400 Bad Request`: Dữ liệu đầu vào không hợp lệ hoặc thiếu trường bắt buộc.
  * `401 Unauthorized`: Chưa đăng nhập, token sai hoặc đã hết hạn.
  * `403 Forbidden`: Không có quyền truy cập tài nguyên (ví dụ: sai mật khẩu phòng).
  * `404 Not Found`: Không tìm thấy tài nguyên (không tồn tại mã phòng, user ID).
  * `422 Unprocessable Entity`: Lỗi validate dữ liệu từ Pydantic schema.
  * `500 Internal Server Error`: Lỗi phát sinh từ server.

---

## 2. NHÓM API XÁC THỰC (AUTHENTICATION)

### 2.1. Đăng ký tài khoản mới (Register)
* **Method & Path:** `POST /api/auth/register`
* **Quyền truy cập:** Công khai (Public)
* **Request Body:**
  ```json
  {
    "email": "minhanh@example.com",
    "username": "minhanh",
    "password": "Password123!",
    "full_name": "Minh Anh"
  }
  ```
* **Response (201 Created):**
  ```json
  {
    "id": 1,
    "email": "minhanh@example.com",
    "username": "minhanh",
    "full_name": "Minh Anh",
    "avatar_initials": "MA",
    "elo_rating": 1000,
    "created_at": "2026-10-19T10:00:00Z"
  }
  ```
* **Lỗi có thể xảy ra:**
  * `400 Bad Request`: Email hoặc Username đã tồn tại trong hệ thống.
  * `422 Unprocessable Entity`: Mật khẩu ngắn hơn 6 ký tự hoặc email sai định dạng.

---

### 2.2. Đăng nhập (Login)
* **Method & Path:** `POST /api/auth/login`
* **Quyền truy cập:** Công khai (Public)
* **Request Body:**
  ```json
  {
    "username": "minhanh",
    "password": "Password123!"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "token_type": "bearer",
    "user": {
      "id": 1,
      "email": "minhanh@example.com",
      "username": "minhanh",
      "full_name": "Minh Anh",
      "avatar_initials": "MA",
      "elo_rating": 1000
    }
  }
  ```
* **Lỗi có thể xảy ra:**
  * `401 Unauthorized`: Sai tên đăng nhập hoặc mật khẩu.

---

### 2.3. Lấy thông tin tài khoản hiện tại (Get Current User)
* **Method & Path:** `GET /api/auth/me`
* **Quyền truy cập:** Yêu cầu Bearer Token
* **Headers:** `Authorization: Bearer <token>`
* **Response (200 OK):**
  ```json
  {
    "id": 1,
    "email": "minhanh@example.com",
    "username": "minhanh",
    "full_name": "Minh Anh",
    "avatar_initials": "MA",
    "elo_rating": 1000,
    "matches_played": 12,
    "matches_won": 9
  }
  ```

---

## 3. NHÓM API QUẢN LÝ PHÒNG ĐẤU (ROOMS)

### 3.1. Tạo phòng thi đấu mới (Create Room)
* **Method & Path:** `POST /api/rooms`
* **Quyền truy cập:** Yêu cầu Bearer Token
* **Request Body:**
  ```json
  {
    "title": "Chuyến đi Đà Lạt",
    "story_id": 1,
    "total_sentences": 10,
    "is_private": true,
    "password": "123"
  }
  ```
  *(Ghi chú: Nếu `is_private = false`, trường `password` có thể để trống hoặc null).*
* **Response (201 Created):**
  ```json
  {
    "room_code": "EB2048",
    "title": "Chuyến đi Đà Lạt",
    "story_id": 1,
    "total_sentences": 10,
    "is_private": true,
    "status": "waiting",
    "host": {
      "id": 1,
      "username": "minhanh",
      "full_name": "Minh Anh",
      "avatar_initials": "MA"
    },
    "created_at": "2026-10-19T10:15:00Z"
  }
  ```

---

### 3.2. Lấy danh sách các phòng đang mở (List Public Rooms)
* **Method & Path:** `GET /api/rooms/public`
* **Quyền truy cập:** Yêu cầu Bearer Token
* **Query Parameters:**
  * `limit` (Optional, default: 20): Số lượng phòng tối đa cần lấy.
* **Response (200 OK):**
  ```json
  [
    {
      "room_code": "EB2048",
      "title": "Chuyến đi Đà Lạt",
      "story_title": "Một ngày ở Đà Lạt",
      "total_sentences": 10,
      "is_private": true,
      "player_count": 1,
      "max_players": 2,
      "host_name": "Minh Anh",
      "status": "waiting",
      "created_at": "2026-10-19T10:15:00Z"
    },
    {
      "room_code": "EB8912",
      "title": "Cà phê sáng Sài Gòn",
      "story_title": "Nhịp sống Sài Gòn",
      "total_sentences": 5,
      "is_private": false,
      "player_count": 1,
      "max_players": 2,
      "host_name": "Quốc Huy",
      "status": "waiting",
      "created_at": "2026-10-19T10:18:00Z"
    }
  ]
  ```

---

### 3.3. Xác thực quyền vào phòng riêng tư (Verify Room Access)
* **Method & Path:** `POST /api/rooms/verify-access`
* **Quyền truy cập:** Yêu cầu Bearer Token
* **Request Body:**
  ```json
  {
    "room_code": "EB2048",
    "password": "123"
  }
  ```
* **Response (200 OK):**
  ```json
  {
    "access_granted": true,
    "room_code": "EB2048",
    "message": "Mật khẩu phòng chính xác."
  }
  ```
* **Lỗi có thể xảy ra:**
  * `403 Forbidden`: Mật khẩu phòng không đúng.
  * `404 Not Found`: Mã phòng không tồn tại.
  * `400 Bad Request`: Phòng đã đủ 2 người hoặc trận đấu đang diễn ra.

---

## 4. NHÓM API ĐỀ THI / CÂU CHUYỆN (STORIES)

### 4.1. Lấy danh sách câu chuyện để làm chủ đề phòng (List Stories)
* **Method & Path:** `GET /api/stories`
* **Response (200 OK):**
  ```json
  [
    {
      "id": 1,
      "title": "Một ngày ở Đà Lạt",
      "difficulty": "Intermediate",
      "total_sentences": 10,
      "excerpt": "Sáng sớm, tôi thức dậy trong một căn homestay nhỏ ở Đà Lạt..."
    }
  ]
  ```

---

## 5. ĐẶC TẢ GIAO THỨC WEBSOCKET THỜI GIAN THỰC (REAL-TIME WS)

### 5.1. Kết nối & Xác thực (Handshake)
* **URL:** `ws://localhost:8000/ws/room/{room_code}?token={jwt_token}`
* **Quy trình bắt tay:**
  1. Client khởi tạo kết nối kèm `room_code` trên đường dẫn và `token` trong URL query.
  2. Server kiểm tra tính hợp lệ của token và trạng thái của phòng `room_code`.
  3. Nếu phòng đã đủ 2 người và user này không nằm trong danh sách người chơi trước đó, server gửi mã đóng `CloseCode = 4003 (Room Full)`.
  4. Nếu thành công, server chấp nhận socket và gửi thông điệp `ROOM_STATE` ban đầu cho client.

---

### 5.2. Các gói tin Client gửi lên Server (Client $\rightarrow$ Server Actions)

Mọi gói tin Client gửi lên đều có cấu trúc JSON chung:
```json
{
  "action": "<ACTION_NAME>",
  "payload": { ... }
}
```

#### Hành động 1: Bật / Tắt trạng thái sẵn sàng (`TOGGLE_READY`)
* Dùng ở màn hình Phòng chờ (#3:3981).
* **Payload:**
  ```json
  {
    "action": "TOGGLE_READY"
  }
  ```

#### Hành động 2: Bắt đầu trận đấu (`START_GAME`)
* Chỉ dành cho Chủ phòng (Host) bấm khi cả 2 người đã `is_ready = true`.
* **Payload:**
  ```json
  {
    "action": "START_GAME"
  }
  ```

#### Hành động 3: Nộp bản dịch từng câu (`SUBMIT_SENTENCE`)
* Dùng ở màn hình Sàn đấu (#3:4138) khi người dùng bấm `Ctrl + Enter` hoặc nút "Gửi & sang câu tiếp".
* **Payload:**
  ```json
  {
    "action": "SUBMIT_SENTENCE",
    "payload": {
      "sentence_index": 5,
      "translation": "Although it was raining, we still decided to walk around the lake."
    }
  }
  ```

#### Hành động 4: Rời phòng (`LEAVE_ROOM`)
* **Payload:**
  ```json
  {
    "action": "LEAVE_ROOM"
  }
  ```

---

### 5.3. Các sự kiện Server phát về Client (Server $\rightarrow$ Client Broadcast)

Mọi sự kiện Server phát đều có cấu trúc:
```json
{
  "event": "<EVENT_NAME>",
  "data": { ... }
}
```

#### Sự kiện 1: Trạng thái phòng hiện tại (`ROOM_STATE`)
* Gửi ngay khi người chơi vừa kết nối vào phòng thành công.
* **Data:**
  ```json
  {
    "event": "ROOM_STATE",
    "data": {
      "room_code": "EB2048",
      "title": "Chuyến đi Đà Lạt",
      "status": "waiting",
      "total_sentences": 10,
      "players": [
        {
          "id": 1,
          "username": "minhanh",
          "full_name": "Minh Anh",
          "avatar_initials": "MA",
          "is_host": true,
          "is_ready": true
        },
        {
          "id": 2,
          "username": "hoangnam",
          "full_name": "Hoàng Nam",
          "avatar_initials": "HN",
          "is_host": false,
          "is_ready": false
        }
      ],
      "can_start": false
    }
  }
  ```

#### Sự kiện 2: Có người chơi mới vào hoặc rời đi (`PLAYER_JOINED` / `PLAYER_LEFT`)
* **Data khi vào:**
  ```json
  {
    "event": "PLAYER_JOINED",
    "data": {
      "id": 2,
      "username": "hoangnam",
      "full_name": "Hoàng Nam",
      "avatar_initials": "HN",
      "is_host": false,
      "is_ready": false
    }
  }
  ```

#### Sự kiện 3: Cập nhật trạng thái Sẵn sàng (`PLAYER_READY_CHANGED`)
* **Data:**
  ```json
  {
    "event": "PLAYER_READY_CHANGED",
    "data": {
      "user_id": 2,
      "is_ready": true,
      "can_start": true
    }
  }
  ```

#### Sự kiện 4: Khởi động trận đấu (`GAME_STARTING`)
* Báo hiệu cả 2 client bắt đầu hiệu ứng đếm ngược 3 giây trước khi vào sàn đấu.
* **Data:**
  ```json
  {
    "event": "GAME_STARTING",
    "data": {
      "countdown_seconds": 3,
      "story": {
        "title": "Một ngày ở Đà Lạt",
        "full_text": "Sáng sớm, tôi thức dậy trong một căn homestay nhỏ ở Đà Lạt. Không khí se lạnh khiến tôi muốn ra ngoài khám phá thành phố...",
        "sentences": [
          { "index": 0, "text": "Sáng sớm, tôi thức dậy trong một căn homestay nhỏ ở Đà Lạt." },
          { "index": 1, "text": "Không khí se lạnh khiến tôi muốn ra ngoài khám phá thành phố." },
          { "index": 5, "text": "Mặc dù trời mưa, chúng tôi vẫn quyết định đi bộ quanh hồ." }
        ]
      },
      "time_per_sentence": 120
    }
  }
  ```

#### Sự kiện 5: Cập nhật tiến độ đối thủ (`OPPONENT_PROGRESS`)
* Gửi sang cho người chơi còn lại mỗi khi đối thủ gửi xong 1 câu.
* **Data:**
  ```json
  {
    "event": "OPPONENT_PROGRESS",
    "data": {
      "opponent_id": 2,
      "completed_sentences": 6,
      "total_sentences": 10
    }
  }
  ```

#### Sự kiện 6: Trạng thái đang chấm điểm AI (`MATCH_GRADING`)
* Khi cả 2 đã nộp đủ số câu, server phát thông báo này để Client hiện màn hình Loading / Chờ AI phân tích.
* **Data:**
  ```json
  {
    "event": "MATCH_GRADING",
    "data": {
      "message": "Tất cả người chơi đã nộp bài. AI đang chấm điểm và phân tích ngữ pháp..."
    }
  }
  ```

#### Sự kiện 7: Kết quả trận đấu chính thức (`MATCH_RESULTS`)
* Chứa toàn bộ điểm số, tiêu chí, bảng xếp hạng và nhận xét AI chi tiết từng câu.
* **Data:**
  ```json
  {
    "event": "MATCH_RESULTS",
    "data": {
      "winner_id": 1,
      "winner_name": "Minh Anh",
      "elo_change": 5,
      "players": [
        {
          "id": 1,
          "name": "Minh Anh",
          "rank": 1,
          "total_score": 86,
          "criteria": {
            "meaning": 36,
            "grammar": 25,
            "vocabulary": 17,
            "naturalness": 8
          }
        },
        {
          "id": 2,
          "name": "Hoàng Nam",
          "rank": 2,
          "total_score": 81,
          "criteria": {
            "meaning": 34,
            "grammar": 23,
            "vocabulary": 16,
            "naturalness": 8
          }
        }
      ],
      "sentence_reviews": [
        {
          "sentence_index": 5,
          "source_vi": "Mặc dù trời mưa, chúng tôi vẫn quyết định đi bộ quanh hồ.",
          "player_scores": {
            "1": 8.0,
            "2": 7.5
          },
          "player_translations": {
            "1": "Although it was raining, we still decided walking around the lake.",
            "2": "Even though rain, we decided walk around the lake."
          },
          "ai_suggested_translation": "Although it was raining, we still decided to walk around the lake.",
          "grammar_explanation": "Sau động từ decide, ta dùng cấu trúc to-infinitive (decide to do sth), không dùng dạng V-ing (walking).",
          "diff_highlight": {
            "incorrect_fragment": "walking",
            "suggested_fragment": "to walk"
          }
        }
      ]
    }
  }
  ```
