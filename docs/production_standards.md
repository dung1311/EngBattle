# BỘ TIÊU CHUẨN PRODUCTION (PRODUCTION-GRADE STANDARDS)

> **Mục tiêu:** Đảm bảo dự án dù phục vụ mục đích học tập nhưng từ kiến trúc, mã nguồn, bảo mật, xử lý lỗi đến cơ sở hạ tầng đều đạt chuẩn vận hành môi trường Production thực thụ.

---

## 1. SO SÁNH GIỮA CODE "LÀM THỬ" (TOY/DEV) VÀ CODE "LÀM THẬT" (PRODUCTION)

| Hạng mục | Bản Tutorial / Làm thử (Không đạt chuẩn) | Chuẩn Production (Bắt buộc áp dụng) |
| :--- | :--- | :--- |
| **Cơ sở dữ liệu** | Dùng `Base.metadata.create_all()`, dùng SQLite cho môi trường có ghi đồng thời nhiều. | Dùng **PostgreSQL** + **Alembic Migrations**, cấu hình Connection Pooling chặt chẽ (`pool_size`, `max_overflow`, `pool_recycle`). |
| **WebSocket** | Lưu connection trong biến bộ nhớ `dict` nội bộ của tiến trình. | Tách rời State và Socket. Sử dụng **Redis Pub/Sub** để sẵn sàng chạy nhiều Uvicorn workers hoặc scale ngang. |
| **Bảo mật Token WS** | Truyền trực tiếp JWT trên URL query (`?token=ey...`) bị lộ trong access log. | Sử dụng cơ chế **Single-use Handshake Ticket** (Vé tạm thời hiệu lực 30s) hoặc **HttpOnly Secure Cookie**. |
| **Cấu hình (Config)** | Đọc file `.env` thủ công, hardcode secret key. | Sử dụng **`pydantic-settings`** với validation kiểu dữ liệu nghiêm ngặt, crash server ngay lập tức nếu thiếu biến môi trường quan trọng. |
| **Gọi AI Service** | Gọi trực tiếp `await llm()`, không xử lý timeout, không có retry. | Bọc trong **`tenacity` (Retry with Exponential Backoff + Jitter)**, có Circuit Breaker và cơ chế Fallback khi LLM gặp sự cố hoặc nghẽn quota. |
| **Logging** | Dùng lệnh `print()` tùy tiện trong code. | **Structured Logging** (JSON log có timestamp, trace_id, level, module) giúp tra cứu lỗi nhanh chóng. |
| **Frontend Network** | Viết `fetch()` phân tán, không reconnect WebSocket khi mạng chập chờn. | **Axios Interceptor** tập trung, Custom Hook WebSocket có cơ chế **Heartbeat (Ping/Pong) + Auto-reconnect với Exponential Backoff**. |
| **Giao diện React** | Không có Error Boundary, lỗi JavaScript làm trắng toát toàn bộ màn hình. | **React Error Boundary** bao bọc các vùng giao diện chính kèm màn hình Fallback thân thiện. |

---

## 2. QUY CHUẨN BACKEND FASTAPI

### 2.1. Quản lý Cấu hình (Settings)
* File: `app/core/config.py`
* Phải kế thừa `BaseSettings` từ `pydantic-settings`.
* Không có giá trị mặc định nguy hiểm cho `SECRET_KEY` ở môi trường Production.
```python
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

class Settings(BaseSettings):
    PROJECT_NAME: str = "EngBattle API"
    ENVIRONMENT: str = Field(default="development") # development / staging / production
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7 # 7 ngày
    
    DATABASE_URL: str
    REDIS_URL: str = "redis://localhost:6379/0"
    GEMINI_API_KEY: str

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

settings = Settings()
```

### 2.2. Cơ chế Xác thực WebSocket an toàn (Ticket-based Handshake)
Thay vì truyền JWT dài hạn trên query parameter (bị ghi vào log của Nginx và trình duyệt), ta dùng chuẩn Ticket:
1. Client gửi `POST /api/auth/ws-ticket` với header `Authorization: Bearer <token>`.
2. Backend sinh một chuỗi ngẫu nhiên mã hóa 64-bit (Ticket), lưu vào Redis với TTL = 30 giây.
3. Client mở socket: `ws://domain/ws/room/EB2048?ticket=<random_ticket>`.
4. Backend lấy ticket ra từ Redis, xác nhận user và xóa ticket ngay lập tức (Single-use).

### 2.3. Quản lý Kết nối WebSocket đa tiến trình (Redis Pub/Sub)
* Không dùng `dict` nội bộ để broadcast, vì Uvicorn chạy 2 workers sẽ không nhìn thấy kết nối của nhau.
* Sử dụng kênh Redis: `room:{room_code}:events`. Mọi tin nhắn nộp bài, ready, start đều bắn qua Redis và broadcast đến các worker đang giữ socket của người chơi.

### 2.4. Khả năng chống chịu của AI Grader (Resilience)
* LLM là dịch vụ của bên thứ ba, có thể bị chậm (latency spikes) hoặc lỗi mạng ngắt quãng.
* Áp dụng thư viện `tenacity`:
```python
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception_type

@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=10),
    retry=retry_if_exception_type(Exception),
    reraise=True
)
async def call_llm_with_retry(prompt: str) -> str:
    # Gọi Gemini / OpenAI
    pass
```

---

## 3. QUY CHUẨN FRONTEND REACT

### 3.1. Cơ chế Tự phục hồi WebSocket (Auto-Reconnection)
* Mạng di động (4G/Wifi) thường xuyên bị rớt gói tin hoặc tắt màn hình điện thoại khiến socket bị "đóng băng" (zombie connection).
* Custom Hook `useRoomSocket` phải đáp ứng:
  1. Gửi gói tin `PING` định kỳ mỗi 25 giây, nếu server không phản hồi `PONG` sau 10 giây thì chủ động ngắt và kết nối lại.
  2. Tự động kết nối lại (Auto-reconnect) theo thuật toán lũy thừa: lần 1 sau 1s, lần 2 sau 2s, lần 3 sau 4s, tối đa 15s.

### 3.2. Error Boundary
* Bọc toàn bộ route Sàn đấu (`/battle`) và Kết quả (`/results`) trong `<ErrorBoundary>`:
```tsx
import React, { Component, ErrorInfo, ReactNode } from "react";

interface Props { children: ReactNode; }
interface State { hasError: boolean; }

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false };

  public static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center">
          <h2 className="text-xl font-bold text-gray-800">Đã xảy ra sự cố hiển thị</h2>
          <button onClick={() => window.location.reload()} className="mt-4 px-4 py-2 bg-blue-600 text-white rounded">
            Tải lại trang
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
```

---

## 4. QUY TRÌNH DEPLOY PRODUCTION TRÊN VPS

1. **Dockerized Environment (Khuyên dùng):**
   * `frontend`: Nginx Alpine serving static HTML/JS/CSS.
   * `backend`: FastAPI Python 3.11-slim.
   * `database`: PostgreSQL 16 Alpine.
   * `redis`: Redis 7 Alpine.
   * Cả 4 dịch vụ quản lý qua `docker-compose.yml` với healthchecks và auto-restart (`restart: unless-stopped`).
2. **Reverse Proxy & SSL:**
   * Caddy Server hoặc Nginx Certbot tự động cấp chứng chỉ HTTPS / WSS Let's Encrypt.
   * Giao tiếp client bắt buộc qua `https://` và `wss://` (Bảo mật tuyệt đối bản dịch và token).
