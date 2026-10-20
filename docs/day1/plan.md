# KẾ HOẠCH CHI TIẾT NGÀY 1: KHỞI TẠO NỀN TẢNG CONTAINER HÓA (DOCKER & SCAFFOLDING)

> **Thời lượng:** 2 tiếng (120 phút)
> **Mục tiêu:** Xây dựng nền tảng hạ tầng phát triển chuẩn Monorepo gồm **PostgreSQL 16**, **Redis 7** qua Docker Compose; khởi tạo **FastAPI backend** với `pydantic-settings`, CORS, Structured Logging và Healthcheck; khởi tạo **React Vite TypeScript frontend** với TailwindCSS và Design Tokens từ Figma.

---

## 📅 BẢNG PHÂN BỔ THỜI GIAN (TIMELINE 120 PHÚT)

| Chặng | Thời gian | Nội dung công việc chính | Kết quả đầu ra (Deliverables) |
| :---: | :---: | :--- | :--- |
| **Chặng 1** | 00 – 30m | Hạ tầng Docker (Postgres 16 + Redis 7) | `docker-compose.dev.yml`, `.env`, `.env.example` |
| **Chặng 2** | 30 – 65m | Backend FastAPI (Pydantic Settings + Healthcheck) | `backend/`, `app/core/config.py`, `GET /health` |
| **Chặng 3** | 65 – 100m | Frontend React Vite (Tailwind v4 + Design Tokens Figma) | `frontend/`, `vite.config.ts`, Theme Tokens (`@theme`) |
| **Chặng 4** | 100 – 120m | Ghép nối 2 chiều + Kiểm tra nghiệm thu (DoD) | Script `start-dev.sh`, UI chào mừng kết nối API |

---

## 🛠️ CHI TIẾT TỪNG CHẶNG VÀ HƯỚNG DẪN THỰC HIỆN

### CHẶNG 1: HẠ TẦNG DOCKER & BIẾN MÔI TRƯỜNG (00 – 30 PHÚT)

#### 1.1. Mục tiêu kỹ thuật
* Khởi chạy PostgreSQL 16 và Redis 7 thông qua Docker Compose ở môi trường cục bộ để phục vụ phát triển.
* Thiết lập biến môi trường chuẩn 12-Factor App thông qua `.env` và mẫu `.env.example`.

#### 1.2. Các file cần tạo
* **File `docker-compose.dev.yml` (ở thư mục gốc):**
  ```yaml
  version: '3.8'

  services:
    postgres:
      image: postgres:16-alpine
      container_name: engbattle_postgres_dev
      environment:
        POSTGRES_USER: engbattle
        POSTGRES_PASSWORD: engbattle_secret
        POSTGRES_DB: engbattle_dev
      ports:
        - "5432:5432"
      volumes:
        - pgdata_dev:/var/lib/postgresql/data
      restart: unless-stopped
      healthcheck:
        test: ["CMD-SHELL", "pg_isready -U engbattle -d engbattle_dev"]
        interval: 5s
        timeout: 5s
        retries: 5

    redis:
      image: redis:7-alpine
      container_name: engbattle_redis_dev
      ports:
        - "6379:6379"
      restart: unless-stopped
      healthcheck:
        test: ["CMD", "redis-cli", "ping"]
        interval: 5s
        timeout: 3s
        retries: 5

  volumes:
    pgdata_dev:
      name: engbattle_pgdata_dev
  ```

* **File `.env.example`:**
  ```bash
  # Application Environment
  PROJECT_NAME="EngBattle API"
  ENVIRONMENT=development
  DEBUG=true
  SECRET_KEY=generate_a_secure_random_key_here_for_dev

  # Database & Redis
  DATABASE_URL=postgresql+asyncpg://engbattle:engbattle_secret@localhost:5432/engbattle_dev
  REDIS_URL=redis://localhost:6379/0

  # AI Service (Gemini API)
  GEMINI_API_KEY=your_gemini_api_key_here

  # Frontend CORS
  FRONTEND_URL=http://localhost:5173
  ```

#### 1.3. Lệnh thực thi & Kiểm tra
```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d
docker compose -f docker-compose.dev.yml ps
```

---

### CHẶNG 2: KHỞI TẠO BACKEND FASTAPI CHUẨN PRODUCTION (30 – 65 PHÚT)

#### 2.1. Cấu trúc thư mục Backend
```
backend/
├── app/
│   ├── api/
│   │   ├── __init__.py
│   │   └── health.py
│   ├── core/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   └── logging.py
│   ├── __init__.py
│   └── main.py
├── requirements.txt
└── venv/
```

#### 2.2. Danh sách thư viện (`backend/requirements.txt`)
```text
fastapi>=0.110.0
uvicorn[standard]>=0.28.0
pydantic-settings>=2.2.0
sqlalchemy>=2.0.28
asyncpg>=0.29.0
redis>=5.0.3
httpx>=0.27.0
python-dotenv>=1.0.1
```

#### 2.3. Cấu hình tập trung `backend/app/core/config.py`
Sử dụng `pydantic-settings` kế thừa `BaseSettings` để tự động đọc và kiểm tra kiểu dữ liệu của biến môi trường:
```python
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    PROJECT_NAME: str = "EngBattle API"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = Field(..., description="JWT Secret Key")

    DATABASE_URL: str = Field(..., description="PostgreSQL Async Connection URL")
    REDIS_URL: str = Field(..., description="Redis Connection URL")
    GEMINI_API_KEY: str = Field(default="", description="Google Gemini API Key")

    FRONTEND_URL: str = Field(default="http://localhost:5173")

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()
```

#### 2.4. Endpoint Healthcheck `backend/app/api/health.py`
Thực hiện ping thực tế vào cả PostgreSQL và Redis để bảo đảm cả 2 dịch vụ đều sẵn sàng:
```python
from fastapi import APIRouter
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text
import redis.asyncio as aioredis
from app.core.config import settings

router = APIRouter()

@router.get("/health", tags=["System"])
async def check_health():
    health_status = {
        "status": "healthy",
        "services": {
            "postgres": "unknown",
            "redis": "unknown"
        }
    }

    # 1. Kiểm tra PostgreSQL
    try:
        engine = create_async_engine(settings.DATABASE_URL)
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        health_status["services"]["postgres"] = "connected"
        await engine.dispose()
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["services"]["postgres"] = f"error: {str(e)}"

    # 2. Kiểm tra Redis
    try:
        r = aioredis.from_url(settings.REDIS_URL)
        ping_result = await r.ping()
        health_status["services"]["redis"] = "connected" if ping_result else "unreachable"
        await r.close()
    except Exception as e:
        health_status["status"] = "degraded"
        health_status["services"]["redis"] = f"error: {str(e)}"

    return health_status
```

#### 2.5. Khởi tạo FastAPI App `backend/app/main.py`
Cấu hình CORS Middleware an toàn và gán router healthcheck.

---

### CHẶNG 3: KHỞI TẠO FRONTEND REACT VITE TYPESCRIPT VỚI TAILWIND CSS V4 (65 – 100 PHÚT)

#### 3.1. Cài đặt React Vite & Tailwind CSS v4
```bash
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install
npm install -D tailwindcss @tailwindcss/vite
npm install lucide-react axios clsx tailwind-merge
```

> [!NOTE]
> **Tailwind CSS v4** đã loại bỏ hoàn toàn `tailwind.config.js` và `postcss.config.js`. Thay vào đó, Tailwind v4 tích hợp trực tiếp qua Vite plugin `@tailwindcss/vite` và cấu hình token ngay trong CSS thông qua directive `@theme`.

#### 3.2. Cấu hình Vite Plugin `frontend/vite.config.ts`
Thêm plugin `@tailwindcss/vite` vào file cấu hình của Vite:
```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
})
```

#### 3.3. Cấu hình Design Tokens Figma với `@theme` trong `frontend/src/index.css`
Đồng bộ trực tiếp các tokens trích xuất từ file Figma `#3:5252` bằng cú pháp CSS `@theme` hiện đại của Tailwind v4:
```css
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
@import "tailwindcss";

@theme {
  /* Brand Colors trích xuất từ Figma #3:5252 */
  --color-brand-blue: #2563EB;
  --color-brand-light: #EFF5FF;
  --color-brand-border: #E5E7EB;
  --color-brand-subtle: #D1D5DB;
  --color-brand-slate: #111827;
  --color-brand-muted: #6B7280;
  --color-brand-canvas: #F9FAFB;
  --color-brand-card: #FFFFFF;
  --color-brand-emerald: #065F46;
  --color-brand-amber: #D97706;

  /* Typography */
  --font-sans: 'Inter', system-ui, -apple-system, sans-serif;

  /* Border Radius */
  --radius-card: 18px;
  --radius-btn: 12px;
  --radius-input: 8px;
}

body {
  font-family: var(--font-sans);
  background-color: var(--color-brand-canvas);
  color: var(--color-brand-slate);
}
```

---

### CHẶNG 4: GHÉP NỐI & NGHIỆM THU (100 – 120 PHÚT)

#### 4.1. Axios Client `frontend/src/api/client.ts`
```typescript
import axios from 'axios';

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8080',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
  },
});
```

#### 4.2. Màn hình chào mừng kiểm tra Healthcheck `frontend/src/App.tsx`
Render giao diện chào mừng có logo EngBattle ⚡ và bảng trạng thái kết nối tới Backend, PostgreSQL, Redis.

#### 4.3. Script khởi động phát triển `start-dev.sh` (ở thư mục gốc)
```bash
#!/bin/bash
echo "⚡ Starting EngBattle Development Environment..."

# 1. Khởi động Docker containers
docker compose --env-file backend/.env -f backend/docker/docker-compose.dev.yml up -d

# 2. Khởi động Backend (Background)
cd backend
source venv/bin/activate
uvicorn app.main:app --reload --port 8080 &
BACKEND_PID=$!
cd ..

# 3. Khởi động Frontend
cd frontend
npm run dev &
FRONTEND_PID=$!
cd ..

echo "✅ Dev servers started!"
echo "Backend: http://localhost:8080/docs"
echo "Frontend: http://localhost:5173"

# Dừng toàn bộ tiến trình khi bấm Ctrl+C
trap "kill $BACKEND_PID $FRONTEND_PID; exit" INT
wait
```

---

## 🧠 TỪ KHÓA CHUYÊN NGÀNH CẦN NẮM (KEY CONCEPTS)

1. **Monorepo:** Cấu trúc dự án chứa cả Backend và Frontend trong một kho mã nguồn duy nhất nhưng quản lý độc lập về môi trường chạy và gói phụ thuộc.
2. **Persistent Volumes trong Docker:** Kỹ thuật gắn thư mục lưu trữ ngoài máy chủ thật (`pgdata_dev`) vào trong container để đảm bảo dữ liệu cơ sở dữ liệu không bị xóa khi tắt/bật container.
3. **Pydantic BaseSettings & The 12-Factor App:** Phương pháp quản lý cấu hình chuẩn quốc tế. Mọi tham số bảo mật và chuỗi kết nối đều được đưa ra biến môi trường, không bao giờ được hardcode trong code.
4. **Fail-Fast:** Triết lý phần mềm: nếu thiếu thông số kết nối hoặc database không chạy, server phải dừng ngay lập tức khi khởi động và in thông báo lỗi rõ ràng, thay vì chạy tiếp để sinh lỗi ngầm sau đó.
5. **CORS (Cross-Origin Resource Sharing):** Cơ chế an ninh của trình duyệt kiểm soát việc trang web tại domain này (`localhost:5173`) gọi API sang domain khác (`localhost:8080`).
6. **Healthcheck Probe:** Endpoint tiêu chuẩn công nghiệp (`/health`) cho phép kiểm tra thực tế tình trạng kết nối của database và cache service.

---

## 📚 NGUỒN TÀI LIỆU TRA CỨU CHÍNH THỐNG (OFFICIAL RESOURCES)

* 📖 **FastAPI Settings & Environment:**
  [https://fastapi.tiangolo.com/advanced/settings/](https://fastapi.tiangolo.com/advanced/settings/)
* 📖 **Pydantic Settings Guide:**
  [https://docs.pydantic.dev/latest/concepts/pydantic_settings/](https://docs.pydantic.dev/latest/concepts/pydantic_settings/)
* 📖 **FastAPI CORSMiddleware:**
  [https://fastapi.tiangolo.com/tutorial/cors/](https://fastapi.tiangolo.com/tutorial/cors/)
* 📖 **Vite Guide & Environment Variables:**
  [https://vite.dev/guide/env-and-mode.html](https://vite.dev/guide/env-and-mode.html)
* 📖 **Tailwind CSS v4 Documentation:**
  [https://tailwindcss.com/docs/v4-beta](https://tailwindcss.com/docs/v4-beta)
* 📖 **Docker Compose Specification:**
  [https://docs.docker.com/compose/compose-file/](https://docs.docker.com/compose/compose-file/)

---

## ✅ TIÊU CHÍ NGHIỆM THU NGÀY 1 (DEFINITION OF DONE)

Khi hết 2 tiếng, Ngày 1 chỉ được tính là hoàn thành khi:
1. Lệnh `docker compose --env-file backend/.env -f backend/docker/docker-compose.dev.yml ps` hiển thị 2 container `engbattle_postgres` và `engbattle_redis` đều đang chạy healthy.
2. Truy cập `http://localhost:8080/docs` mở được giao diện Swagger UI của FastAPI.
3. Truy cập `http://localhost:8080/health` trả về JSON:
   ```json
   {
     "status": "healthy",
     "services": {
       "postgres": "connected",
       "redis": "connected"
     }
   }
   ```
4. Truy cập `http://localhost:5173` mở được trang web React hiển thị logo EngBattle ⚡ và huy hiệu xanh báo `Postgres: connected`, `Redis: connected`, không có lỗi console.

