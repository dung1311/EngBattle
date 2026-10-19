# THIẾT KẾ CƠ SỞ DỮ LIỆU (DATABASE SCHEMA SPECIFICATION)

Tài liệu này định nghĩa chi tiết cấu trúc bảng (Tables), kiểu dữ liệu (Data Types), quan hệ khóa ngoại (Relationships & Foreign Keys), chỉ mục (Indexes) và dữ liệu mẫu khởi tạo (Seed Data) cho hệ thống **EngBattle**.

---

## 1. SƠ ĐỒ THỰC THỂ MỐI QUAN HỆ (ER DIAGRAM)

```mermaid
erDiagram
    USERS ||--o{ ROOMS : "hosts"
    USERS ||--o{ ROOM_PARTICIPANTS : "joins"
    USERS ||--o{ MATCH_PLAYER_RESULTS : "has results"
    USERS ||--o{ MATCH_SENTENCE_SUBMISSIONS : "submits"

    STORIES ||--|{ SENTENCES : "contains"
    STORIES ||--o{ ROOMS : "used in"

    ROOMS ||--|{ ROOM_PARTICIPANTS : "has players"
    ROOMS ||--o| MATCHES : "generates"

    MATCHES ||--|{ MATCH_PLAYER_RESULTS : "scores"
    MATCHES ||--|{ MATCH_SENTENCE_SUBMISSIONS : "records"
    SENTENCES ||--o{ MATCH_SENTENCE_SUBMISSIONS : "evaluated for"
```

---

## 2. CHI TIẾT CÁC BẢNG DỮ LIỆU (TABLE DEFINITIONS)

### 2.1. Bảng `users` (Người dùng)
Lưu thông tin tài khoản, danh tính và điểm xếp hạng kỹ năng (ELO).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID định danh duy nhất |
| `email` | `VARCHAR(255)` | Unique, Not Null, Indexed | Email đăng nhập |
| `username` | `VARCHAR(50)` | Unique, Not Null, Indexed | Tên đăng nhập / Handle |
| `hashed_password` | `VARCHAR(255)` | Not Null | Mật khẩu băm Bcrypt |
| `full_name` | `VARCHAR(100)` | Not Null | Tên hiển thị (ví dụ: "Minh Anh") |
| `avatar_initials` | `VARCHAR(5)` | Not Null | 2 chữ cái avatar (ví dụ: "MA", "HN") |
| `elo_rating` | `INTEGER` | Default 1000, Not Null | Điểm xếp hạng ELO |
| `matches_played` | `INTEGER` | Default 0, Not Null | Tổng số trận đã tham gia |
| `matches_won` | `INTEGER` | Default 0, Not Null | Tổng số trận thắng |
| `created_at` | `DATETIME` | Default CURRENT_TIMESTAMP | Thời điểm tạo tài khoản |
| `updated_at` | `DATETIME` | Default CURRENT_TIMESTAMP | Thời điểm cập nhật cuối |

---

### 2.2. Bảng `stories` (Bộ đề bài / Câu chuyện dịch)
Chứa nội dung các bài văn được dùng làm ngữ cảnh chung trong các trận đấu.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID bộ đề |
| `title` | `VARCHAR(150)` | Not Null | Tên bài văn (ví dụ: *"Một ngày ở Đà Lạt"*) |
| `difficulty` | `VARCHAR(20)` | Default 'Intermediate' | Mức độ: Easy, Intermediate, Hard |
| `full_text_vi` | `TEXT` | Not Null | Toàn bộ bài văn tiếng Việt |
| `created_at` | `DATETIME` | Default CURRENT_TIMESTAMP | Ngày tạo |

---

### 2.3. Bảng `sentences` (Từng câu trong bài văn)
Tách nhỏ bài văn thành từng câu cụ thể phục vụ vòng lặp thi đấu.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID câu |
| `story_id` | `INTEGER` | Foreign Key (`stories.id`), Not Null | Thuộc bài văn nào |
| `sentence_order` | `INTEGER` | Not Null | Thứ tự câu (từ 1 đến 10) |
| `text_vi` | `TEXT` | Not Null | Nội dung câu tiếng Việt |
| `reference_en` | `TEXT` | Nullable | Bản dịch tiếng Anh tham khảo chuẩn |

* **Index:** `INDEX idx_story_order (story_id, sentence_order)`

---

### 2.4. Bảng `rooms` (Phòng thi đấu)
Lưu thông tin phiên phòng chơi, mã PIN và cấu hình trận.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID nội bộ |
| `code` | `VARCHAR(10)` | Unique, Not Null, Indexed | Mã PIN phòng (ví dụ: `EB2048`) |
| `title` | `VARCHAR(150)` | Not Null | Tiêu đề phòng (ví dụ: *"Chuyến đi Đà Lạt"*) |
| `story_id` | `INTEGER` | Foreign Key (`stories.id`), Not Null | Bài văn được chọn |
| `host_id` | `INTEGER` | Foreign Key (`users.id`), Not Null | Người tạo phòng |
| `total_sentences`| `INTEGER` | Default 10, Not Null | Số câu thi đấu: 3, 5, 8 hoặc 10 |
| `is_private` | `BOOLEAN` | Default FALSE, Not Null | Phòng công khai hay riêng tư |
| `password_hash` | `VARCHAR(255)` | Nullable | Mật khẩu phòng (nếu là private) |
| `status` | `VARCHAR(20)` | Default 'waiting' | 'waiting', 'in_battle', 'finished' |
| `created_at` | `DATETIME` | Default CURRENT_TIMESTAMP | Thời điểm mở phòng |

---

### 2.5. Bảng `room_participants` (Thành viên trong phòng)
Quản lý người chơi trong một phòng (tối đa 2 người).

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID bản ghi |
| `room_id` | `INTEGER` | Foreign Key (`rooms.id`), Not Null | Thuộc phòng nào |
| `user_id` | `INTEGER` | Foreign Key (`users.id`), Not Null | Người chơi nào |
| `is_host` | `BOOLEAN` | Default FALSE, Not Null | Có phải chủ phòng không |
| `is_ready` | `BOOLEAN` | Default FALSE, Not Null | Trạng thái sẵn sàng đấu |
| `joined_at` | `DATETIME` | Default CURRENT_TIMESTAMP | Thời điểm vào phòng |

* **Unique Constraint:** `UNIQUE (room_id, user_id)` (Một user không thể vào 2 lần trong 1 phòng).

---

### 2.6. Bảng `matches` (Lịch sử trận đấu)
Lưu trữ thông tin một trận đấu đã diễn ra.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID trận đấu |
| `room_id` | `INTEGER` | Foreign Key (`rooms.id`), Not Null | Diễn ra từ phòng nào |
| `winner_id` | `INTEGER` | Foreign Key (`users.id`), Nullable | ID người thắng (hoặc null nếu hòa) |
| `status` | `VARCHAR(20)` | Default 'ongoing' | 'ongoing', 'grading', 'completed' |
| `started_at` | `DATETIME` | Default CURRENT_TIMESTAMP | Thời gian bắt đầu đấu |
| `finished_at` | `DATETIME` | Nullable | Thời gian hoàn tất & có điểm |

---

### 2.7. Bảng `match_player_results` (Kết quả tổng kết theo người chơi)
Lưu thang điểm 4 tiêu chí và biến động điểm xếp hạng sau trận đấu.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID bản ghi |
| `match_id` | `INTEGER` | Foreign Key (`matches.id`), Not Null | Thuộc trận đấu nào |
| `user_id` | `INTEGER` | Foreign Key (`users.id`), Not Null | Người chơi |
| `rank_position` | `INTEGER` | Not Null | Hạng 1 hoặc Hạng 2 |
| `total_score` | `INTEGER` | Not Null | Tổng điểm (trên thang 100) |
| `meaning_score` | `INTEGER` | Not Null | Điểm Đúng ý (tối đa 40) |
| `grammar_score` | `INTEGER` | Not Null | Điểm Ngữ pháp (tối đa 30) |
| `vocab_score` | `INTEGER` | Not Null | Điểm Từ vựng (tối đa 20) |
| `natural_score` | `INTEGER` | Not Null | Điểm Tự nhiên (tối đa 10) |
| `elo_change` | `INTEGER` | Not Null | Biến động ELO (ví dụ: +5 hoặc -5) |

---

### 2.8. Bảng `match_sentence_submissions` (Chi tiết nộp bài & Nhận xét AI từng câu)
Lưu bản dịch thực tế của từng người chơi cho mỗi câu, điểm câu đó và lời phân tích của AI.

| Tên cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | Primary Key, Auto Increment | ID bản ghi |
| `match_id` | `INTEGER` | Foreign Key (`matches.id`), Not Null | Thuộc trận đấu nào |
| `sentence_id` | `INTEGER` | Foreign Key (`sentences.id`), Not Null | Câu nào trong bài |
| `user_id` | `INTEGER` | Foreign Key (`users.id`), Not Null | Ai nộp |
| `submitted_text` | `TEXT` | Not Null | Bản dịch tiếng Anh thực tế |
| `sentence_score` | `FLOAT` | Not Null | Điểm câu đó (trên thang 10, ví dụ 8.0) |
| `ai_suggested_text`| `TEXT` | Not Null | Câu gợi ý tối ưu từ AI |
| `grammar_explanation`| `TEXT` | Not Null | Lời giải thích ngữ pháp của AI |
| `error_highlight` | `TEXT` | Nullable | JSON chứa từ sai và từ gợi ý thay |
| `submitted_at` | `DATETIME` | Default CURRENT_TIMESTAMP | Thời điểm nộp câu |

---

## 3. DỮ LIỆU MẪU BAN ĐẦU (INITIAL SEED DATA)

Dữ liệu mẫu này được trích xuất trực tiếp từ thiết kế Figma (Frame Sàn đấu `#3:4138`) để bạn khởi tạo database là có ngay bài thi đấu chuẩn:

### 3.1. Bài văn mẫu (`stories`)
* **Tiêu đề:** *"Một ngày ở Đà Lạt"*
* **Độ khó:** `Intermediate`
* **Nội dung 10 câu (`sentences`):**
  1. *Sáng sớm, tôi thức dậy trong một căn homestay nhỏ ở Đà Lạt.*
     $\rightarrow$ Ref: *"Early in the morning, I woke up in a small homestay in Da Lat."*
  2. *Không khí se lạnh khiến tôi muốn ra ngoài khám phá thành phố.*
     $\rightarrow$ Ref: *"The chilly air made me want to go outside and explore the city."*
  3. *Sau bữa sáng, tôi cùng bạn bè ghé một quán cà phê nhỏ ở trung tâm.*
     $\rightarrow$ Ref: *"After breakfast, I went to a small cafe in the city center with my friends."*
  4. *Từ cửa sổ, chúng tôi ngắm những con phố yên tĩnh trong làn sương mỏng.*
     $\rightarrow$ Ref: *"From the window, we watched the quiet streets blanketed in thin mist."*
  5. *Đến gần trưa, trời bắt đầu mưa khi cả nhóm tới hồ Xuân Hương.*
     $\rightarrow$ Ref: *"Toward noon, it began to rain as our group arrived at Xuan Huong Lake."*
  6. **(Câu tâm điểm trong Figma):** *Mặc dù trời mưa, chúng tôi vẫn quyết định đi bộ quanh hồ.*
     $\rightarrow$ Ref: *"Although it was raining, we still decided to walk around the lake."*
  7. *Dọc đường, chúng tôi dừng lại chụp ảnh những bông hoa đang nở bên lối đi.*
     $\rightarrow$ Ref: *"Along the way, we stopped to take photos of the blooming flowers by the footpath."*
  8. *Sau đó, cả nhóm ghé một quán bánh mì xíu mại để ăn trưa và tránh mưa.*
     $\rightarrow$ Ref: *"Afterward, the group stopped at a shumai baguette stall for lunch and to take shelter from the rain."*
  9. *Buổi chiều, mưa ngớt dần và chúng tôi ngồi trò chuyện trong một quán cà phê nhìn ra hồ.*
     $\rightarrow$ Ref: *"In the afternoon, the rain subsided, and we sat chatting in a cafe overlooking the lake."*
  10. *Chuyến đi ngắn đã để lại cho chúng tôi nhiều kỷ niệm ấm áp và khó quên.*
      $\rightarrow$ Ref: *"The short trip left us with many warm and unforgettable memories."*
