# EngBattle ⚡

> Nền tảng thi đấu dịch thuật tiếng Anh - tiếng Việt thời gian thực (1v1 Real-time English Translation Battle) kết hợp AI phân tích & chấm điểm chuyên sâu.

---

## 🚀 Giới thiệu dự án

**EngBattle** giải quyết vấn đề học dịch thuật khô khan bằng cơ chế "Gamification":
1. **Thi đấu trực tiếp 1v1:** Hai người chơi cùng bước vào một sàn đấu, cùng đọc một câu chuyện ngữ cảnh hoàn chỉnh và dịch từng câu theo thời gian thực (đếm ngược 2 phút/câu).
2. **AI Grader chuyên nghiệp:** Tự động phân tích bản dịch theo 4 tiêu chí chuẩn mực:
   - **Đúng ý** (Fidelity / Meaning - 40 điểm)
   - **Ngữ pháp** (Grammar accuracy - 30 điểm)
   - **Từ vựng** (Vocabulary & Collocations - 20 điểm)
   - **Tự nhiên** (Fluency & Naturalness - 10 điểm)
3. **Phân tích Diff & Gợi ý sửa lỗi:** So sánh từng câu trực quan, chỉ ra cụm từ sai và gợi ý cách diễn đạt tối ưu của người bản xứ kèm lời giải thích ngữ pháp ngắn gọn.

---

## 🛠️ Công nghệ sử dụng (Tech Stack)

* **Frontend:** React 18+, Vite, TypeScript, TailwindCSS, Lucide Icons.
* **Backend:** FastAPI (Python 3.11+), Uvicorn, WebSockets, Pydantic v2, SQLAlchemy.
* **Cơ sở dữ liệu:** SQLite (Local Dev) / PostgreSQL (Production).
* **Trí tuệ nhân tạo (AI):** Google Gemini API / OpenAI API với Structured Output.

---

## 📚 Tài liệu kỹ thuật chi tiết

Toàn bộ tài liệu thiết kế và quy chuẩn của dự án được lưu trữ trong thư mục [`docs/`](./docs/README.md):

* 🏛️ [Kiến trúc hệ thống (System Architecture)](./docs/architecture.md)
* 🔌 [Đặc tả REST API & Giao thức WebSocket](./docs/api_specification.md)
* 🗄️ [Thiết kế Cơ sở dữ liệu (Database Schema)](./docs/database_schema.md)
* 🤖 [Đặc tả Kỹ thuật AI Chấm điểm](./docs/ai_grading_spec.md)
* 🎨 [Hệ thống thiết kế giao diện (UI/UX Design System)](./docs/ui_ux_design_system.md)
* 🛡️ [Tiêu chuẩn Kỹ thuật Production-Grade](./docs/production_standards.md)
* ⏱️ [Kế hoạch Sprint 12 ngày (Sprint Plan)](./docs/sprint_plan.md)

---

## 🏁 Bắt đầu phát triển (Quick Start)

Dự án được tổ chức theo lộ trình 12 ngày (mỗi ngày 2 tiếng). Xem chi tiết tại [docs/sprint_plan.md](./docs/sprint_plan.md).
