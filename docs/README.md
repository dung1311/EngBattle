# THƯ VIỆN TÀI LIỆU DỰ ÁN ENGBATTLE (PROJECT DOCUMENTATION)

Chào mừng bạn đến với kho tài liệu kỹ thuật hoàn chỉnh của dự án **EngBattle** — Nền tảng đấu dịch tiếng Anh 1v1 đối kháng thời gian thực kết hợp AI chấm điểm sâu.

Thư mục `docs/` được cấu trúc theo đúng chuẩn các dự án phần mềm chuyên nghiệp, đóng vai trò là "Single Source of Truth" (Nguồn chân lý duy nhất) xuyên suốt quá trình thiết kế, lập trình và vận hành sản phẩm.

---

## 📚 MỤC LỤC TÀI LIỆU (DOCUMENTATION INDEX)

| Tài liệu | Mô tả chi tiết | Đường dẫn |
| :--- | :--- | :--- |
| **1. Kiến trúc hệ thống** | Tổng quan kiến trúc Monorepo (FastAPI + React), sơ đồ kết nối WebSocket, luồng dữ liệu Sequence Diagram, thiết kế bảo mật JWT & CORS. | [architecture.md](./architecture.md) |
| **2. Đặc tả API & WebSocket** | Toàn bộ REST API (Auth, Room, Stories) và chuẩn gói tin thời gian thực qua WebSocket (Client Actions & Server Events). | [api_specification.md](./api_specification.md) |
| **3. Thiết kế Cơ sở dữ liệu** | Sơ đồ thực thể ERD, cấu trúc 8 bảng (`users`, `rooms`, `matches`, `sentences`...), khóa ngoại, chỉ mục và dữ liệu mẫu khởi tạo. | [database_schema.md](./database_schema.md) |
| **4. Đặc tả AI Chấm điểm** | 4 tiêu chí chấm điểm (Đúng ý 40đ, Ngữ pháp 30đ, Từ vựng 20đ, Tự nhiên 10đ), Prompt System kỹ thuật, Pydantic Structured Output và thuật toán so sánh Diff. | [ai_grading_spec.md](./ai_grading_spec.md) |
| **5. Design System (UI/UX)** | Bảng màu chuẩn Hex, Typography Tokens (Inter), Bo góc (Radius), và đặc tả chi tiết 7 màn hình Figma (`kEjalSbJ4y5Xib02a8Gkzk`). | [ui_ux_design_system.md](./ui_ux_design_system.md) |
| **6. Tiêu chuẩn Production** | Bộ nguyên tắc kỹ thuật Production-grade: PostgreSQL + Alembic, Redis Pub/Sub cho WebSocket, Ticket-based Auth, Retry Resilience và Error Boundaries. | [production_standards.md](./production_standards.md) |
| **7. Kế hoạch Sprint 12 ngày** | Lộ trình phân bổ công việc theo từng ngày (2 tiếng/ngày = 24 giờ), mục tiêu, thời gian biểu chia nhỏ 30–45 phút và tiêu chí nghiệm thu (DoD). | [sprint_plan.md](./sprint_plan.md) |
| **8. Kế hoạch Ngày 1** | Kế hoạch hành động chi tiết 120 phút Ngày 1: Docker Compose (Postgres + Redis), FastAPI backend, React frontend, từ khóa và tài liệu tra cứu. | [day1/plan.md](./day1/plan.md) |
| **9. Kế hoạch Ngày 2** | Kế hoạch hành động chi tiết 120 phút Ngày 2: SQLAlchemy 2.0 Async, Alembic Migrations, Bcrypt, JWT Auth, WS Ticket và SlowAPI Rate Limiting. | [day2/plan.md](./day2/plan.md) |

---

## 🎯 CÁCH SỬ DỤNG TÀI LIỆU KHI LÀM VIỆC

1. **Trước khi bắt đầu code một tính năng:** Mở `sprint_plan.md` để xem mục tiêu của ngày hôm đó, đối chiếu với `api_specification.md` hoặc `ui_ux_design_system.md` để lấy thông số chính xác.
2. **Khi viết Backend:** Tuân thủ đúng tên trường và kiểu dữ liệu trong `database_schema.md` và mã lỗi trong `api_specification.md`.
3. **Khi dựng Frontend React:** Sử dụng đúng mã màu và cỡ chữ quy định trong `ui_ux_design_system.md`.
4. **Khi tích hợp AI:** Áp dụng đúng cấu trúc Prompt và Pydantic Schema trong `ai_grading_spec.md`.
