---
name: engbattle-figma
description: >-
  Provides connection details, file key, MCP tools, and step-by-step instructions
  to read and inspect the official EngBattle Figma design file. Use this skill whenever
  implementing UI components, styling pages, extracting design tokens, downloading
  icons/images, or verifying UI/UX matching with Figma.
---

# Kỹ năng Truy cập & Khai thác Figma cho EngBattle (EngBattle Figma Skill)

Tài liệu kỹ năng này hướng dẫn bất kỳ AI Agent nào cách kết nối và trích xuất dữ liệu thiết kế từ file Figma chính thức của dự án **EngBattle**.

---

## 1. THÔNG TIN FILE FIGMA (FIGMA METADATA)

* **Tên file trên Figma:** `EngBatle` *(Lưu ý: trên Figma đặt với 1 chữ 't')*
* **File Key:** `kEjalSbJ4y5Xib02a8Gkzk`
* **Đường dẫn trực tiếp:** 
  `https://www.figma.com/design/kEjalSbJ4y5Xib02a8Gkzk/EngBatle`
* **Chủ sở hữu:** Dũng Nguyễn Tiến (`tiendung13112004@gmail.com`)
* **Team:** Dũng's Starter team (`1560968131358500744`)

---

## 2. CẤU HÌNH MCP SERVER (MCP SERVER CONFIGURATION)

Agent có quyền truy cập trực tiếp vào MCP Server tên là **`figma`** (đã được cấu hình trong `~/.gemini/config/mcp_config.json` với Personal Access Token đầy đủ quyền).

### Danh sách 2 Tools có sẵn:
1. **`get_figma_data`**: Đọc cấu trúc cây Node, kích thước, Flexbox layout, mã màu CSS, phông chữ và văn bản.
2. **`download_figma_images`**: Tải trực tiếp các icon SVG hoặc hình ảnh PNG từ Figma vào thư mục dự án `frontend/public/assets`.

---

## 3. DANH SÁCH 7 MÀN HÌNH CHÍNH & NODE ID (CORE FRAMES)

Khi cần đọc chi tiết một màn hình cụ thể, Agent hãy truyền `nodeId` tương ứng vào tool `get_figma_data` để tiết kiệm context:

| STT | Tên màn hình trong Figma | Node ID | Mô tả giao diện |
| :---: | :--- | :---: | :--- |
| **01** | `EngBattle · Đăng nhập` | `#3:5252` | Form đăng nhập + Card minh họa câu song ngữ |
| **02** | `EngBattle · Đăng ký` | `#3:5339` | Form tạo tài khoản + Card lợi ích học tập |
| **03** | `EngBattle · Danh sách phòng đang mở` | `#3:5426` | Danh sách phòng chờ public, nút vào phòng nhanh |
| **04** | `EngBattle · Tạo hoặc tham gia phòng` | `#3:3824` | Lobby chính: Tạo phòng (3/5/8/10 câu, pass) hoặc nhập PIN |
| **05** | `EngBattle · Phòng chờ` | `#3:3981` | Waiting Room: Mã phòng to, 2 người chơi, nút Sẵn sàng |
| **06** | `EngBattle · Thi đấu dịch câu` | `#3:4138` | Sàn đấu: Bài văn ngữ cảnh, câu highlight, ô gõ dịch, timer |
| **07** | `EngBattle · Kết quả và nhận xét AI` | `#3:4284` | Bảng điểm 4 tiêu chí, vinh danh thắng/thua, Diff AI sửa lỗi |

---

## 4. HƯỚNG DẪN DÀNH CHO AGENT (STEP-BY-STEP PROCEDURES)

### 4.1. Cách đọc chi tiết 1 màn hình bất kỳ:
Gọi tool `call_mcp_tool` với cú pháp sau:
```json
{
  "ServerName": "figma",
  "ToolName": "get_figma_data",
  "Arguments": {
    "fileKey": "kEjalSbJ4y5Xib02a8Gkzk",
    "nodeId": "3:4138"
  }
}
```
*(Thay `nodeId` bằng ID của màn hình cần đọc, ví dụ `3:4138` cho sàn đấu hoặc `3:4284` cho trang kết quả).*

### 4.2. Cách tải Icon / Vector SVG về Frontend:
Gọi tool `download_figma_images`:
```json
{
  "ServerName": "figma",
  "ToolName": "download_figma_images",
  "Arguments": {
    "fileKey": "kEjalSbJ4y5Xib02a8Gkzk",
    "localPath": "frontend/public/assets",
    "nodes": [
      {
        "nodeId": "3:4607",
        "fileName": "zap.svg"
      }
    ]
  }
}
```

---

## 5. DESIGN TOKENS NHANH (QUICK REFERENCE)

* **Primary Blue:** `#2563EB`
* **Light Blue Accent:** `#EFF5FF`
* **Nền trang (Canvas):** `#F9FAFB`
* **Thẻ (Cards):** `#FFFFFF`, bo góc `18px`, viền `#E5E7EB`
* **Chữ chính:** `#111827`, Chữ phụ: `#6B7280`
* **Font:** `Inter, sans-serif`
* **Phím tắt nộp bài:** `Ctrl + Enter` (hoặc `Cmd + Enter`)
