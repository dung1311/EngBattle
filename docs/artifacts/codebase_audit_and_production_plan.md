# Kế hoạch Rà Soát Codebase & Chuẩn Hóa Production (EngBattle)

Tài liệu này tổng hợp kết quả rà soát toàn diện hai phần **Frontend** và **Backend**, phân loại cụ thể các điểm cần chuyển ra chỗ dùng chung, các import/file thừa cần xóa bỏ, và bản kế hoạch nâng cấp đưa hệ thống đạt tiêu chuẩn **Production-Ready**.

---

## User Review Required

> [!IMPORTANT]
> **Tách domain Auth và Profile hoàn toàn:**
> - Di chuyển các types `UpdateProfileRequest`, `UserQuotasResponse`, `QuotaDetail`, `DemoFeatureResponse` từ `features/auth/types` sang `features/profile/types`.
> - Di chuyển `DEFAULT_AVATARS` từ `features/auth/constants/` sang `constants/avatars.ts` dùng chung toàn app.
> - Xóa file rác Vite boilerplate `App.css` và component thừa `GuestNav.tsx` ở frontend.
> - Xóa helper `check_exist.py` và các unused imports ở backend.

> [!NOTE]
> Tất cả các bước dọn dẹp đều giữ nguyên 100% chức năng hiện tại và tuân thủ các quy tắc đã thống nhất (chuẩn ngày `dd/mm/yyyy`, dropdown giới tính, linh vật avatar, hover 1s ở mini profile).

---

## 1. Chỗ dùng chung => Chuyển ra chỗ dùng chung (Shared Extraction)

### 1.1 Frontend Shared Logic

| Hạng mục | Hiện trạng (Bị phân tán/Trùng lặp) | Giải pháp dùng chung đề xuất |
| :--- | :--- | :--- |
| **Xử lý ngày tháng `dd/mm/yyyy`** | Hàm parse & format `formatToDdMmYyyy` bị viết lặp lại giống hệt nhau tại `ProfileSetup.tsx` và `ProfileDropdownModal.tsx`. Logic mask phím số và validate ngày hợp lệ nằm rải rác trong component. | Tạo file dùng chung **`frontend/src/utils/date.ts`** chứa:<br>- `formatToDdMmYyyy(dateStr)`<br>- `maskDateInput(value)`<br>- `validateDdMmYyyy(value)` (kiểm tra regex + lịch năm nhuận/số ngày tháng) |
| **Linh vật đại diện (Default Avatars)** | `DEFAULT_AVATARS` đang đặt sâu trong `features/auth/constants/defaultAvatars.ts`, nhưng được Header, App.tsx, ProfileDropdownModal và ProfileSetup cùng gọi. | Chuyển ra **`frontend/src/constants/avatars.ts`** để các features dùng chung trực tiếp, export qua barrel. |
| **User & Profile Types** | `User` (thực thể cốt lõi) và các types hạn mức (`UserQuotasResponse`, `QuotaDetail`, `UpdateProfileRequest`) đang bị gom chung trong `features/auth/types/index.ts`. | - Tạo **`frontend/src/types/user.ts`** cho thực thể `User`.<br>- Tạo **`frontend/src/features/profile/types/index.ts`** cho `UpdateProfileRequest`, `UserQuotasResponse`, `QuotaDetail`.<br>- Giữ lại `features/auth/types/index.ts` chỉ chứa request/response của xác thực (login, register, otp, password). |
| **Giới tính (Gender Options)** | `GENDER_OPTIONS` và hàm `normalizeGender` đang nằm inline trong `ProfileSetup.tsx`. | Chuyển ra **`frontend/src/constants/profile.ts`** để tái sử dụng khi lọc danh sách hoặc hiển thị bảng xếp hạng. |

### 1.2 Backend Shared Logic

| Hạng mục | Hiện trạng | Giải pháp dùng chung đề xuất |
| :--- | :--- | :--- |
| **Xử lý ngày `dd/mm/yyyy`** | Logic parse regex & strptime nằm trực tiếp trong validator của schema `profile.py`, logic serializer nằm trong `auth.py`. | Tạo **`backend/app/utils/date.py`**:<br>- `parse_dd_mm_yyyy(v)`: parse an toàn string `dd/mm/yyyy` (hoặc ISO) thành `datetime.date`.<br>- `format_dd_mm_yyyy(d)`: chuyển `datetime.date` thành chuỗi `dd/mm/yyyy`.<br>- Chuyển hàm timezone `get_vietnam_now()`, `get_vietnam_today_str()` từ `core/permissions.py` vào đây. |
| **Cấu hình Database Pool** | `backend/app/core/database.py` hiện tại mới chỉ có `pool_size=10, max_overflow=5`, thiếu xử lý rớt kết nối. | Thêm `pool_pre_ping=True` và `pool_recycle=1800` để tự động kiểm tra và phục hồi connection khi database drop connection nhàn rỗi. |

---

## 2. Chỗ đang import thừa không dùng => Xoá đi (Dead Code & Unused Imports)

### 2.1 Frontend

1. **[DELETE] `frontend/src/App.css`**: File CSS mẫu mặc định của Vite (2.9KB), không hề được import tại bất kỳ đâu trong `src`.
2. **[DELETE] `frontend/src/features/auth/components/GuestNav.tsx`**: Component điều hướng đăng nhập/đăng ký cũ, không được mount ở đâu.
3. **Dọn dẹp thư mục rỗng**: Xóa hoặc quản lý thư mục rỗng `frontend/src/features/lobby/` và `frontend/src/components/ui/`.
4. **Sửa cảnh báo ESLint trong `App.tsx`**:
   - Khởi tạo `currentUser` bằng hàm lazy init trong `useState(() => getStoredUser())` thay vì gọi `setState` đồng bộ bên trong `useEffect`, loại bỏ render thừa khi tải trang.
   - Sửa dependency array của hook lấy quotas.

### 2.2 Backend

Qua rà soát cây cú pháp trừu tượng (AST), các import thừa được xác định cụ thể:
1. **[DELETE] `backend/app/utils/check_exist.py`**: Chứa hàm `is_field_exists` không được import hay sử dụng ở bất kỳ file nào trong hệ thống.
2. **Loại bỏ unused imports trong các file:**
   - `backend/app/schemas/auth.py`: Xóa `Any` (dòng 4) không còn dùng sau khi chuyển `UpdateProfileRequest`.
   - `backend/app/schemas/profile.py`: Xóa `UserResponse`, `MessageResponse` thừa ở dòng 4.
   - `backend/app/schemas/battle.py`: Xóa `ConfigDict` thừa ở dòng 3.
   - `backend/app/api/auth/auth.py`: Xóa `UserResponse` thừa ở dòng 16.
   - `backend/app/api/auth/services.py`: Xóa `RefreshTokenRequest` thừa ở dòng 36.
   - `backend/app/api/profile/services.py`: Xóa `UserResponse` thừa ở dòng 8.
   - `backend/app/api/battles/services.py`: Xóa `ExamSentence` thừa ở dòng 9.
   - `backend/app/api/rooms/services.py`: Xóa `uuid` (dòng 1) và `or_` (dòng 5) thừa.

---

## 3. Kế Hoạch Chuẩn Hóa Production (Production-Ready Architecture)

Dưới đây là các tiêu chí bắt buộc để ứng dụng chạy ổn định, an toàn và chuyên nghiệp trong môi trường sản xuất:

```mermaid
graph TD
    Client[Client Browser / Mobile] -->|HTTPS Requests| SecHeaders[Security Headers Middleware<br>CSP, HSTS, X-Frame-Options]
    SecHeaders --> RateLimit[SlowAPI Rate Limiter<br>Brute-force & Abuse Protection]
    RateLimit --> ReqID[Request-ID Tracing Middleware<br>UUID per request]
    ReqID --> Router[FastAPI Routers<br>/auth, /profile, /rooms, /battles]
    Router --> CentralErr[Enterprise Exception Handler<br>Structured JSON & Friendly VN Errors]
    Router --> DBPool[SQLAlchemy Engine<br>pool_pre_ping=True, pool_recycle=1800]
    Router --> RedisCluster[Redis Client<br>Retry & Socket Timeouts]
```

### 3.1 Bảo mật & Cấu hình môi trường (Security & Config Hardening)
- **Kiểm soát JWT Secret Key:** Trong `config.py`, nếu `app_environment == "PRODUCTION"`, hệ thống bắt buộc kiểm tra biến môi trường `JWT_SECRET_KEY`. Nếu dùng key mặc định sẽ chặn khởi động và log cảnh báo nguy hiểm.
- **Bảo vệ Brute-force API:**
  - `POST /api/auth/login`: Thêm rate limit `10 requests/phút/IP`.
  - `POST /api/auth/register`: Thêm rate limit `5 requests/phút/IP`.
  - `POST /api/auth/resend-otp`: Giữ cooldown 60s và giới hạn tối đa 5 lần gửi/ngày/email để tránh spam email.
- **Security Headers Middleware:** Thêm middleware tự động thêm các headers bảo vệ:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY` (chống Clickjacking)
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains` (khi chạy HTTPS)

### 3.2 Khả năng chịu tải & Ổn định hạ tầng (Reliability & Resilience)
- **Database Connection Resiliency:**
  - `pool_pre_ping=True`: Tránh lỗi `500 Server Error` khi Postgres server đóng idle connection.
  - `pool_recycle=1800`: Làm mới connection định kỳ mỗi 30 phút.
  - `pool_timeout=30`: Giới hạn chờ lấy connection từ pool.
- **Redis Connection Guard:**
  - Thêm cấu hình timeout kết nối: `socket_connect_timeout=5`, `socket_timeout=5`, `health_check_interval=30`.
- **Healthcheck `/health` tiêu chuẩn:**
  - Trả về mã HTTP `503 Service Unavailable` nếu PostgreSQL hoặc Redis không kết nối được (giúp Load Balancer / Kubernetes tự động nhận biết pod lỗi).

### 3.3 Tracing & Logging chuyên nghiệp (Observability)
- **Request-ID Tracking Middleware:** Mỗi request khi gửi tới backend sẽ được gắn một mã `X-Request-ID` (UUID7). Mã này được gắn vào response header và mọi log phát sinh trong request đó để dễ dàng tra cứu lỗi khi người dùng phản ánh.
- **Structured Logging:** Cấu hình logger xuất định dạng có timestamp, log level, module, request ID, status code và thời gian xử lý (latency ms).

### 3.4 Trải nghiệm người dùng Frontend (Frontend UX & Stability)
- **React ErrorBoundary:** Bọc toàn bộ ứng dụng bằng một component `ErrorBoundary`. Nếu xảy ra lỗi JavaScript bất ngờ, hiển thị màn hình fallback thân thiện thay vì để màn hình trắng xóa (white screen of death).
- **Hệ thống Toast Notification:** Thay thế các hàm `alert(...)` (ví dụ khi nâng cấp gói thất bại) bằng Toast notification nhẹ nhàng, không chặn luồng thao tác của người dùng.
- **Biến môi trường VITE:** Chuẩn hóa `VITE_API_BASE_URL` trong [frontend/src/config/env.ts](file:///Users/dungnt/DungNT/EngBattle/frontend/src/config/env.ts), đảm bảo fallback mượt mà sang `http://localhost:8080/api` khi chạy local.

---

## 4. Kế Hoạch Triển Khai Theo Giai Đoạn (Proposed Execution Plan)

### Giai đoạn 1: Dọn dẹp & Tách module dùng chung (Shared & Cleanup)
1. **Frontend:**
   - Tạo [frontend/src/utils/date.ts](file:///Users/dungnt/DungNT/EngBattle/frontend/src/utils/date.ts) và đưa các hàm định dạng/validate `dd/mm/yyyy` ra đây.
   - Tạo [frontend/src/constants/avatars.ts](file:///Users/dungnt/DungNT/EngBattle/frontend/src/constants/avatars.ts) và di chuyển `DEFAULT_AVATARS` ra đây.
   - Tạo [frontend/src/constants/profile.ts](file:///Users/dungnt/DungNT/EngBattle/frontend/src/constants/profile.ts) chứa `GENDER_OPTIONS` và `normalizeGender`.
   - Tạo [frontend/src/types/user.ts](file:///Users/dungnt/DungNT/EngBattle/frontend/src/types/user.ts) và chuyển các types profile sang [frontend/src/features/profile/types/index.ts](file:///Users/dungnt/DungNT/EngBattle/frontend/src/features/profile/types/index.ts).
   - Xóa `frontend/src/App.css` và `frontend/src/features/auth/components/GuestNav.tsx`.
   - Cập nhật import trong `App.tsx`, `ProfileSetup.tsx`, `ProfileDropdownModal.tsx`.
   - Sửa cảnh báo `eslint` trong `App.tsx`.
2. **Backend:**
   - Tạo [backend/app/utils/date.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/utils/date.py) cho date parsing & timezone.
   - Xóa [backend/app/utils/check_exist.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/utils/check_exist.py).
   - Xóa toàn bộ các unused imports đã liệt kê ở mục 2.2.
   - Thêm `pool_pre_ping=True`, `pool_recycle=1800` vào [backend/app/core/database.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/core/database.py).

### Giai đoạn 2: Chuẩn hóa Production Backend & Frontend
1. **Backend:**
   - Thêm Security Headers Middleware & Request-ID Middleware vào [backend/app/main.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/main.py).
   - Cập nhật rate limiter cho các endpoint đăng nhập/đăng ký trong [backend/app/api/auth/auth.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/api/auth/auth.py).
   - Nâng cấp [backend/app/api/health.py](file:///Users/dungnt/DungNT/EngBattle/backend/app/api/health.py) trả về 503 nếu service down.
2. **Frontend:**
   - Thêm `ErrorBoundary` bọc trong [frontend/src/main.tsx](file:///Users/dungnt/DungNT/EngBattle/frontend/src/main.tsx).
   - Thêm hệ thống Toast notification đơn giản, đẹp mắt thay thế `alert()`.

---

## 5. Kế Hoạch Kiểm Tra & Xác Nhận (Verification Plan)

### Automated Verification
```bash
# 1. Kiểm tra build frontend và TypeScript
cd /Users/dungnt/DungNT/EngBattle/frontend && npm run build

# 2. Kiểm tra linting frontend
cd /Users/dungnt/DungNT/EngBattle/frontend && npm run lint

# 3. Kiểm tra load backend và cú pháp Python
/Users/dungnt/miniconda3/envs/py311/bin/python -c "import app.main; print('Backend loaded successfully!')"

# 4. Kiểm tra health check
curl -i http://localhost:8080/health
```

### Manual Verification
1. Mở trang chính, đăng nhập và kiểm tra avatar linh vật hiển thị đẹp mắt.
2. Hover vào avatar góc phải (delay 1s) mở popover hồ sơ thu nhỏ, kiểm tra các tag PRO/FREE, ELO, hạn mức.
3. Bấm "Cài đặt hồ sơ" mở modal:
   - Thay đổi linh vật đại diện.
   - Chọn giới tính dropdown (Nam / Nữ / Khác).
   - Nhập ngày sinh định dạng `dd/mm/yyyy`.
   - Bấm "Lưu thông tin" -> Kiểm tra modal không bị đóng, xuất hiện banner xanh báo thành công.
   - Nút dưới chuyển thành "Đóng".
4. Kiểm tra responsive trên các kích thước màn hình khác nhau (desktop, tablet, mobile).
