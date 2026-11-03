# Learn Writing — Danh sách tính năng

Plan chi tiết: `docs/plans/learn_writing.md`. Log triển khai: `docs/logs/learn_writing.md`.

## Mục tiêu
Cho người dùng luyện kỹ năng Writing theo hai định dạng thi IELTS Academic và TOEIC Writing, có AI chấm điểm theo rubric riêng của từng kỳ thi, gồm hai chế độ: **Luyện tập** và **Thi thử**.

## Phạm vi kỳ thi

| Kỳ thi | Phạm vi | Cấu trúc |
|---|---|---|
| IELTS | Chỉ **Academic** | Task 1 (tả biểu đồ/bảng/quy trình, có ảnh, ≥150 từ) + Task 2 (essay, ≥250 từ). Tổng 60 phút |
| TOEIC Writing | Đầy đủ 8 câu | Q1–5 viết 1 câu tả tranh với 2 từ cho sẵn; Q6–7 trả lời email; Q8 essay nêu quan điểm. Khoảng 60 phút |

## Hai chế độ học

| | Luyện tập (practice) | Thi thử (mock) |
|---|---|---|
| Đơn vị | 1 câu hỏi lẻ từ ngân hàng câu hỏi | 1 đề trọn bộ do admin ghép |
| Thời gian | Không tính giờ | Tính giờ, server quản lý `deadline_at` |
| Gợi ý soạn sẵn | Có (dàn ý, từ vựng, cấu trúc câu) | Không |
| Nút "Xin gợi ý" (AI nhận xét bản nháp) | Có, giới hạn số lần mỗi câu | Không |
| Lưu bản nháp | Ctrl+S (không autosave) | Ctrl+S (không autosave) |
| Hết giờ | — | Frontend tự nộp nếu tab còn mở; tab đã đóng thì bài thành `expired`, không chấm |

## Tính năng phía Admin
- **A0. Chủ đề**: admin quản lý danh sách topic riêng cho IELTS và TOEIC.
- **A1. Ngân hàng câu hỏi**: tạo/sửa/xóa mềm/publish câu hỏi theo `exam_type` và `task_type`; upload ảnh (biểu đồ IELTS Task 1, tranh TOEIC Q1–5) thẳng lên Cloudinary bằng chữ ký do backend cấp. Chỉ publish được khi đủ đề bài, ảnh (nếu cần), gợi ý soạn sẵn và bài mẫu.
- **A2. Ghép đề thi thử**: chọn câu hỏi từ ngân hàng ghép thành đề; server kiểm tra đúng cấu trúc kỳ thi trước khi publish.
- **A3. AI sinh gợi ý**: từ đề bài + ảnh, AI sinh dàn ý, từ vựng, cấu trúc câu và bài mẫu; admin duyệt/sửa rồi mới lưu.
- **A4. Bảng quy đổi TOEIC**: admin chỉnh bảng quy đổi tổng điểm thô sang thang 0–200 (lưu trong system settings).
- **A5. Theo dõi bài làm**: xem danh sách bài làm theo trạng thái, chấm lại bài lỗi.

## Tính năng phía User
- **U1. Duyệt nội dung**: xem ngân hàng câu luyện tập (lọc theo kỳ thi, dạng câu, chủ đề, độ khó) và danh sách đề thi thử.
- **U2. Làm bài**: bắt đầu bài, lưu nháp bằng Ctrl+S, nộp bài; vào lại bài đang làm trước deadline.
- **U3. Gợi ý khi luyện tập**: gợi ý soạn sẵn + nút "Xin gợi ý" gọi AI.
- **U4. Kết quả**: một con số điểm + feedback đầy đủ.
- **U5. Lịch sử**: xem lại các bài đã làm và kết quả.

## Quy tắc chấm điểm
- **IELTS**: mỗi task chấm theo 4 tiêu chí ngang nhau — Task Achievement (Task 1) / Task Response (Task 2), Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy (band descriptors cập nhật 05/2023). Band tổng = (Task 1 + 2 × Task 2) / 3, làm tròn 0.5. Thiếu số từ tối thiểu bị trừ ở tiêu chí TA/TR; server tự đếm từ.
- **TOEIC**: AI chấm điểm thô từng câu theo thang ETS; server cộng tổng điểm thô và tra bảng quy đổi trong system settings ra một con số trên thang 0–200.
- Điểm tổng do server tính, không để AI tính.

## Feedback sau khi chấm
1. Nhận xét từng tiêu chí (điểm, điểm mạnh, điểm yếu).
2. Sửa lỗi từng câu (đoạn sai → cách sửa → giải thích ngắn).
3. Bài viết lại ở mức cao hơn, giữ ý chính của người dùng.
4. Bài mẫu của đề (admin đã duyệt).

## Quyền hạn & hạn mức
- Free/Pro dùng quota theo ngày qua `reserve_writing_quota`: lượt chấm luyện tập, lượt thi thử, lượt "Xin gợi ý" mỗi ngày; số lần "Xin gợi ý" mỗi câu đếm trên câu trả lời. Số liệu lấy từ `plan_settings` trong database (admin "Gói & Hạn mức").
- Mọi con số đặt trong config/system settings, không hardcode.

## Vòng đời dữ liệu
- Khi bắt đầu bài, nội dung đề được lưu bản sao (snapshot) vào attempt; admin sửa đề sau đó không ảnh hưởng lịch sử.
- Xóa câu hỏi/đề là xóa mềm; không cho xóa câu hỏi đang nằm trong đề đã publish.
